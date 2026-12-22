import { test, expect, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { trackExternalRequests } from './helpers';

const KEY = 'ABCDEABCDEAB'; // 12 soru

/**
 * Yapay soru kitapçığı: iki sütun, sayfa başına 6 soru, her sayfada yinelenen üst bilgi ve sayfa numarası.
 * 3–4 bağlı sorular (ortak giriş satırı), 5. sorunun son şıkkı "Hepsi", 8. sorunun şıkları tek satırda.
 */
async function questionsPdf() {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica), W = 595.28, H = 841.89;
  let pg: any = null;
  const text = (s: string, x: number, y: number, size = 10) => pg.drawText(s, { x, y: H - y, size, font });
  for (let q = 1; q <= 12; q++) {
    const idx = (q - 1) % 6, col = Math.floor(idx / 3), row = idx % 3;
    if (idx === 0) { pg = doc.addPage([W, H]); text('DENEME SINAVI - FEN LISESI', 40, 34, 9); text(String(doc.getPageCount()), W / 2, H - 24, 9); if (q === 1) text('Bu testte 12 soru vardir. Cevaplarinizi cevap kagidina isaretleyiniz.', 40, 58, 9); }
    const x = col ? 312 : 40; let y = 90 + row * 230;
    if (q === 3) { text('3 ve 4. sorulari asagidaki metne gore cevaplayiniz.', x, y - 22); }
    text(`${q}. Q${q} soru metni burada yer alir`, x, y); y += 14;
    text('ikinci satirda devam eden ifade', x + 12, y); y += 22;
    if (q === 8) { text(['a', 'b', 'c', 'd', 'e'].map((c, k) => `${'ABCDE'[k]}) q8-${c}`).join('   '), x + 12, y); continue; }
    for (let k = 0; k < 5; k++) { text(`${'ABCDE'[k]}) ${q === 5 && k === 4 ? 'Hepsi ' : ''}q${q}-${'abcde'[k]}`, x + 12, y); y += 16; }
  }
  return Buffer.from(await doc.save());
}

async function createExam(page: Page) {
  await page.locator('#tab-sinav').click();
  await page.locator('#ex-new').click();
  await page.locator('#ex-ad').fill('Kitapçık Denemesi');
  await page.locator('#ex-n').fill('12');
  await page.locator('#ex-sections').fill('Fizik 1-6\nKimya 7-12');
  await page.locator('#ex-keyA').fill(KEY);
  await page.locator('#ex-form button[type=submit]').click();
  await expect(page.locator('#kp-status')).toContainText('kaydedildi');
}

test.describe('Optik Okuma kitapçık hazırlayıcı', () => {
  test('soru PDF\'inden A–D kitapçıkları, anahtarlar ve analizde A sırasına çevirme', async ({ page }) => {
    const external = trackExternalRequests(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/optik-okuma/kurum/');
    await createExam(page);
    await page.locator('#tab-kitapcik').click();
    await expect(page.locator('#kt-exam')).toContainText('Kitapçık Denemesi');
    await expect(page.locator('#kt-key')).toHaveValue(KEY);
    await page.locator('#kt-books').selectOption('4');
    await page.locator('#kt-drop input[type=file]').setInputFiles({ name: 'sorular.pdf', mimeType: 'application/pdf', buffer: await questionsPdf() });
    const info = page.locator('#kt-info');
    await expect(info).toContainText('12 soru bulundu', { timeout: 30_000 });
    await expect(info).toContainText('2 sütun');
    await expect(info).toContainText('Şıkları karıştırılabilen soru: 10');
    await expect(info).toContainText('3–4');
    await expect(page.locator('#kt-keys tr')).toHaveCount(4);
    await expect(page.locator('#kt-keys tr').first()).toContainText(KEY);
    await expect(page.locator('#kt-make')).toBeEnabled();

    // ZIP: dört kitapçık + anahtar ve eşleşme dosyaları
    const [dl] = await Promise.all([page.waitForEvent('download'), (await page.locator('#kt-telif').check(), page.locator('#kt-make').click())]);
    expect(dl.suggestedFilename()).toBe('Kitapcik-Denemesi-kitapciklar.zip');
    const zipB64 = readFileSync((await dl.path())!).toString('base64');
    const z = await page.evaluate(async (b64) => {
      const { unzipSync, strFromU8 } = await import('/vendor/fflate@0.8.3/fflate.browser.mjs');
      const { getPdfJs } = await import('/assets/js/ba.js');
      const files = unzipSync(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))), pdfjs = await getPdfJs(), out: any = { names: Object.keys(files).sort(), pages: {} };
      for (const n of out.names) if (n.endsWith('.pdf')) out.pages[n] = (await pdfjs.getDocument({ data: files[n] }).promise).numPages;
      out.keys = strFromU8(files['cevap-anahtarlari.csv']);
      return out;
    }, zipB64);
    expect(z.names).toEqual(['Kitapcik-Denemesi-A-kitapcigi.pdf', 'Kitapcik-Denemesi-B-kitapcigi.pdf', 'Kitapcik-Denemesi-C-kitapcigi.pdf', 'Kitapcik-Denemesi-D-kitapcigi.pdf', 'cevap-anahtarlari.csv', 'soru-eslesmesi.csv']);
    for (const n in z.pages) expect(z.pages[n]).toBeGreaterThanOrEqual(2); // her ders yeni sayfada
    expect(z.keys).toContain(`A;${KEY}`);

    // anahtarları sınava yaz ve planı doğrula
    await page.locator('#kt-write').click();
    await expect(page.locator('#kp-status')).toContainText('anahtarları sınava yazıldı');
    const ex = await page.evaluate(async () => (await import('/optik-okuma/kurum/db.js')).all('sinav').then((a: any[]) => a[0]));
    expect(ex.booklet).toBe(true); expect(ex.books).toBe(4);
    for (const L of 'BCD') {
      const p = ex.sira[L], key = ex[`key${L}`];
      expect(p.q.slice().sort((a: number, b: number) => a - b)).toEqual([...Array(12).keys()]);
      expect(p.q.slice(0, 6).every((q: number) => q < 6)).toBe(true); // ders sınırı korunur
      expect(p.q.indexOf(3) - p.q.indexOf(2)).toBe(1); // 3–4 birlikte ve sırayla
      expect(p.c[p.q.indexOf(4)]).toEqual([0, 1, 2, 3, 4]); // "Hepsi" şıklı soru
      expect(p.c[p.q.indexOf(7)]).toEqual([0, 1, 2, 3, 4]); // şıkları tek satırda
      for (let i = 0; i < 12; i++) expect(key[i]).toBe('ABCDE'[p.c[i].indexOf('ABCDE'.indexOf(KEY[p.q[i]]))]);
    }
    expect(['B', 'C', 'D'].some((L) => ex.sira[L].q.some((q: number, i: number) => q !== i))).toBe(true);

    // farklı karıştırma numarasıyla ikinci basım reddedilir; sınavın anahtarları değişmez (ilk basımın kitapçıkları korunur)
    const seed0 = await page.locator('#kt-seed').inputValue();
    await page.locator('#kt-seed').fill(String(Number(seed0 || 1) + 1)); await page.locator('#kt-seed').dispatchEvent('change');
    await page.locator('#kt-make').click();
    await expect(page.locator('#kp-error')).toContainText('farklı soru ve şık sırasıyla kitapçık basıldı');
    const ex2 = await page.evaluate(async () => (await import('/optik-okuma/kurum/db.js')).all('sinav').then((a: any[]) => a[0]));
    expect(ex2.keyB).toBe(ex.keyB);
    await page.locator('#kt-seed').fill(seed0); await page.locator('#kt-seed').dispatchEvent('change');

    // analizde B kâğıdı A sırasına çevrilir: B anahtarıyla tam doğru kâğıt, A'da da tam doğru olur
    const back = await page.evaluate(async (e) => {
      const K = await import('/optik-okuma/kurum/kitapcik.js');
      return K.answersToA(e.sira.B, e.keyB, 12);
    }, ex);
    expect(back).toBe(KEY);

    // A anahtarı sınav formunda değişirse diğer anahtarlar yeniden hesaplanır
    await page.locator('#tab-sinav').click();
    await page.locator('#ex-rows button', { hasText: 'Düzenle' }).first().click();
    await page.locator('#ex-keyA').fill('EEEEEEEEEEEE');
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('kaydedildi');
    const ex3 = await page.evaluate(async () => (await import('/optik-okuma/kurum/db.js')).all('sinav').then((a: any[]) => a[0]));
    for (const L of 'BCD') for (let i = 0; i < 12; i++) expect(ex3[`key${L}`][i]).toBe('ABCDE'[ex3.sira[L].c[i].indexOf(4)]);

    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('fazla harfli anahtar yazılmaz, şık sayısı farklı sınavda PDF yeniden incelenir, yazılmakta olan anahtar silinmez', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/optik-okuma/kurum/');
    await createExam(page);
    await page.locator('#ex-new').click();
    await page.locator('#ex-ad').fill('Dört Şıklı');
    await page.locator('#ex-n').fill('12');
    await page.locator('#ex-choices').selectOption('4');
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#ex-rows tr')).toHaveCount(2);
    // ok tuşuyla gelinen sekmede de sınav listesi dolar
    await page.locator('#tab-kitapcik').click();
    await page.locator('#kt-exam').selectOption({ label: await page.locator('#kt-exam option', { hasText: 'Kitapçık Denemesi' }).innerText() });
    await page.locator('#kt-drop input[type=file]').setInputFiles({ name: 'sorular.pdf', mimeType: 'application/pdf', buffer: await questionsPdf() });
    await expect(page.locator('#kt-info')).toContainText('karıştırılabilen soru: 10', { timeout: 30_000 });
    await expect(page.locator('#kt-write')).toBeEnabled();
    // araya fazladan bir harf girmiş anahtar bütün kitapçıkların anahtarını kaydırırdı
    await page.locator('#kt-key').fill('ABB' + KEY.slice(2));
    await expect(page.locator('#kt-key-info')).toContainText('13 / 12');
    await expect(page.locator('#kt-write')).toBeDisabled();
    await expect(page.locator('#kt-keys-wrap')).toBeHidden();
    // başka sekmeye gidip dönünce yazılan anahtar durur
    await page.locator('#kt-key').fill('BBBBBBBBBBBB');
    await page.locator('#tab-sinav').click(); await page.locator('#tab-kitapcik').click();
    await expect(page.locator('#kt-key')).toHaveValue('BBBBBBBBBBBB');
    // 5 şıklı PDF, 4 şıklı sınava geçilince eski çözümlemeyle basılamaz: şıklar yeniden aranır (E şıkkı kaybolmaz)
    await page.locator('#kt-exam').selectOption({ label: await page.locator('#kt-exam option', { hasText: 'Dört Şıklı' }).innerText() });
    await expect(page.locator('#kt-info')).toContainText('karıştırılabilen soru: 0', { timeout: 30_000 });
    await page.locator('#kt-key').fill('ABCDABCDABCE');
    await expect(page.locator('#kt-key-info')).toContainText('4 şıklı');
    await expect(page.locator('#kt-write')).toBeDisabled();
    expect(errors).toEqual([]);
  });

  test('gerçek kitapçık düzeni: her testte 1\'den numaralama, dar sütun arası, açıklama maddeleri, grup girişi', async ({ page }) => {
    // ÖSYM ve yayınevi kitapçıklarındaki düzenin yapay karşılığı (gerçek kitapçıklar telifli olduğu için depoya konmaz):
    // test başında "1. Bu testte … soru vardır." maddeleri, iki test (1–6 ve 1–6), sütunlar arası 8 pt, "4 - 5. soruları …" girişi.
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const { analyze } = await import('/optik-okuma/kurum/kitapcik.js');
      const W = 595, H = 842, cw = 5; // öğe genişliği: karakter başına 5 pt
      const it = (str: string, x: number, y: number, size = 10) => ({ str, x, y, w: str.length * cw, size });
      const page = (test: string, nos: number[][]) => {
        const items: any[] = [it('1. ' + test.toUpperCase() + ' TESTI', 230, 40, 11), it('1. Bu testte 6 soru vardir.', 40, 70, 8), it('2. Cevaplarinizi cevap kagidinin ilgili kismina isaretleyiniz.', 40, 82, 8)];
        nos.forEach((col, c) => col.forEach((no, k) => {
          const x = c ? 300 : 40, y = 130 + k * 220;
          if (no === 4) items.push(it('4 - 5. sorulari asagidaki bilgilere gore cevaplayiniz.', x, y - 20));
          // sol sütun satırları sütun arasına kadar uzanır (x 40–292), sağ sütun 300'de başlar
          items.push(it(`${no}. ` + 'x'.repeat(46), x, y), it('y'.repeat(50), x + 2, y + 14));
          for (let j = 0; j < 5; j++) items.push(it(`${'ABCDE'[j]}) secenek ${j}`, x + 2, y + 40 + j * 16));
        }));
        items.push(it('Diger sayfaya geciniz.', 480, 800, 9));
        return { w: W, h: H, items };
      };
      const an = analyze([page('Turkce', [[1, 2, 3], [4, 5, 6]]), page('Matematik', [[1, 2, 3], [4, 5, 6]])], 5);
      return { n: an.questions.length, tests: an.tests, groups: an.groups, locals: an.questions.map((q: any) => q.local), intro: an.questions.filter((q: any) => q.intro).map((q: any) => [q.no, q.intro.span]), choices: an.questions.filter((q: any) => q.choices).length };
    });
    expect(r.n).toBe(12);
    expect(r.tests).toEqual([[1, 6], [7, 12]]);
    expect(r.locals).toEqual([1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6]);
    expect(r.groups).toEqual([[4, 5], [10, 11]]);
    expect(r.intro).toEqual([[4, 1], [10, 1]]);
    expect(r.choices).toBe(12);
  });

  test('metin katmanı olmayan PDF için açık uyarı', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    await createExam(page);
    await page.locator('#tab-kitapcik').click();
    const doc = await PDFDocument.create(); doc.addPage([595.28, 841.89]);
    await page.locator('#kt-drop input[type=file]').setInputFiles({ name: 'tarama.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) });
    await expect(page.locator('#kt-warn')).toContainText('PDF\'te metin yok', { timeout: 20_000 });
    await expect(page.locator('#kt-make')).toBeDisabled();
  });

  test('güvenli basım: filigran, numaralı kopyalar, mikro yazı, basım kaydı ve sızan kopyayı bulma', async ({ page }) => {
    const external = trackExternalRequests(page);
    await page.goto('/optik-okuma/kurum/');
    await createExam(page);
    await page.locator('#tab-kitapcik').click();
    await expect(page.locator('#kt-wm')).toHaveValue('Kitapçık Denemesi');
    await expect(page.locator('#kt-log')).toContainText('Henüz basım yok');
    await page.locator('#kt-wm').fill('Deneme Kursu · Kitapçık Denemesi');
    await page.locator('#kt-copies').fill('3');
    await page.locator('#kt-note').fill('Salon 2');
    await page.locator('#kt-drop input[type=file]').setInputFiles({ name: 'sorular.pdf', mimeType: 'application/pdf', buffer: await questionsPdf() });
    await expect(page.locator('#kt-info')).toContainText('12 soru bulundu', { timeout: 30_000 });
    const [dl] = await Promise.all([page.waitForEvent('download'), (await page.locator('#kt-telif').check(), page.locator('#kt-make').click())]);
    const zipB64 = readFileSync((await dl.path())!).toString('base64');
    const r = await page.evaluate(async (b64) => {
      const { unzipSync } = await import('/vendor/fflate@0.8.3/fflate.browser.mjs');
      const { getPdfJs } = await import('/assets/js/ba.js');
      const files = unzipSync(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))), pdfjs = await getPdfJs();
      const d = await pdfjs.getDocument({ data: files['Kitapcik-Denemesi-B-kitapcigi.pdf'] }).promise, texts: string[] = [];
      for (let i = 1; i <= d.numPages; i++) texts.push((await (await d.getPage(i)).getTextContent()).items.map((t: any) => t.str).join(' '));
      return { pages: d.numPages, texts };
    }, zipB64);
    expect(r.pages).toBe(6); // 3 kopya × 2 sayfa
    expect(r.texts[0]).toContain('Kopya B-001'); expect(r.texts[2]).toContain('Kopya B-002'); expect(r.texts[5]).toContain('Kopya B-003');
    expect(r.texts[0]).toContain('B-001 · B-001 ·'); // mikro yazı
    expect(r.texts[0]).toContain('Deneme Kursu · Kitapçık Denemesi'); // filigran
    await expect(page.locator('#kt-log tr')).toHaveCount(1);
    await expect(page.locator('#kt-log')).toContainText('B-001…B-003');
    await expect(page.locator('#kt-log')).toContainText('Salon 2');
    // yeniden basım: numaralar devam eder
    await page.locator('#kt-copies').fill('2'); await page.locator('#kt-note').fill('Salon 3');
    await Promise.all([page.waitForEvent('download'), (await page.locator('#kt-telif').check(), page.locator('#kt-make').click())]);
    await expect(page.locator('#kt-log tr')).toHaveCount(2);
    await expect(page.locator('#kt-log')).toContainText('B-004…B-005');
    await page.locator('#kt-find').fill('b-5'); await page.locator('#kt-find-btn').click();
    await expect(page.locator('#kt-find-out')).toContainText('B-005: Kitapçık Denemesi');
    await expect(page.locator('#kt-find-out')).toContainText('Salon 3');
    await page.locator('#kt-find').fill('B-009'); await page.locator('#kt-find').press('Enter');
    await expect(page.locator('#kt-find-out')).toContainText('basım kaydında yok');
    // basım kaydı yedekte yer alır
    const bk = await page.evaluate(async () => (await import('/optik-okuma/kurum/db.js')).backup());
    expect(bk.ayar.filter((x: any) => String(x.id).startsWith('basim:')).length).toBe(2);
    expect(external).toEqual([]);
  });
});
