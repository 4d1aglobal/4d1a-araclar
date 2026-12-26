import { test, expect, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fx, trackExternalRequests } from './helpers';

const LET = 'ABCDE';
type Opts = { n: number; choices: number; key: string; seed: number; rot?: number; no?: string; name?: string; dbl?: number; erase?: boolean; booklet?: string };

/** Sayfadaki form.js ile doldurulmuş ve taranmış gibi görünen bir kâğıt üretir. */
async function makeSheet(page: Page, o: Opts) {
  const r = await page.evaluate(async (opts) => {
    const F = await import('/optik-okuma/form.js');
    const s = F.sample(opts.n, opts.choices, opts.key, opts.seed, opts);
    return { png: s.canvas.toDataURL('image/png').split(',')[1], truth: s.truth as number[] };
  }, o);
  return { buffer: Buffer.from(r.png, 'base64'), truth: r.truth };
}
function expected(truth: number[], key: string, from = 1, to = truth.length) {
  let D = 0, Y = 0, B = 0;
  truth.forEach((p, i) => { if (i < from - 1 || i > to - 1) return; if (p === -1) B++; else if (p === LET.indexOf(key[i])) D++; else Y++; });
  return { D, Y, B };
}
const fmt = (x: number) => (Math.round(x * 100) / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const KEY40 = 'ABCDEEDCBAABCDEEDCBAABCDEEDCBAABCDEEDCBA';

test.describe('Optik Okuma', () => {
  test('öğrenci kâğıtlarının açıldığı sayfada reklam kodu yok', async ({ page }) => {
    await page.goto('/optik-okuma/');
    await expect(page.locator('.ba-ad, script[src*="ads.js"], script[src*="googlesyndication"]')).toHaveCount(0);
  });
  test('örnek kâğıtlar okunur; çift işaret uyarısı çıkar; dış istek yok', async ({ page }) => {
    const external = trackExternalRequests(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/optik-okuma/');
    await expect(page.locator('#results')).toBeHidden();
    await page.locator('#demo').click();
    await expect(page.locator('#rows tr')).toHaveCount(3);
    await expect(page.locator('#rows tr').nth(0)).toContainText('1 soru kontrol');
    await expect(page.locator('#rows tr').nth(0)).toContainText('1042');
    await expect(page.locator('#rows tr').nth(2)).toContainText('Temiz');
    await expect(page.locator('#t-count')).toHaveText('3');
    await page.locator('#rows tr').nth(0).click();
    await expect(page.locator('#flags .oo-flag')).toContainText('18. soru · çift işaret');
    // elle düzeltme puanı günceller
    const before = await page.locator('#rows tr').nth(0).locator('td').nth(6).textContent();
    await page.locator('#flags select').selectOption('-1');
    await expect(page.locator('#rows tr').nth(0).locator('td').nth(6)).not.toHaveText(before!);
    await page.locator('#demo-clear').click();
    await expect(page.locator('#results')).toBeHidden();
    await expect(page.locator('#opt-key')).toHaveValue('');
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('eğik ve ters taranmış kâğıtlar doğru okunur, CSV iner', async ({ page }) => {
    await page.goto('/optik-okuma/');
    const a = await makeSheet(page, { n: 40, choices: 5, key: KEY40, seed: 101, rot: 1.6, no: '204', name: 'Ayşe', erase: true });
    const b = await makeSheet(page, { n: 40, choices: 5, key: KEY40, seed: 202, rot: 181.2, no: '317', name: 'Ali' });
    await page.locator('#opt-key').fill(KEY40);
    await page.locator('#drop input[type=file]').setInputFiles([
      { name: 'a.png', mimeType: 'image/png', buffer: a.buffer }, { name: 'b.png', mimeType: 'image/png', buffer: b.buffer }]);
    await expect(page.locator('#rows tr')).toHaveCount(2, { timeout: 30_000 });
    for (const [i, s, no] of [[0, a, '204'], [1, b, '317']] as const) {
      const e = expected(s.truth, KEY40), td = page.locator('#rows tr').nth(i).locator('td');
      await expect(td.nth(3)).toHaveText(no);
      await expect(td.nth(4)).toHaveText(String(e.D));
      await expect(td.nth(5)).toHaveText(String(e.Y));
      await expect(td.nth(6)).toHaveText(String(e.B));
    }
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#csv').click()]);
    expect(dl.suggestedFilename()).toBe('optik-sonuclar.csv');
    const csv = readFileSync((await dl.path())!, 'utf8');
    expect(csv).toContain('Öğrenci No;Doğru;Yanlış;Boş;Net');
    expect(csv.trim().split('\r\n')).toHaveLength(3);
  });

  test('100 soruluk 4 şıklı kâğıt PDF içinden okunur; ilk sayfa cevap anahtarı olur', async ({ page }) => {
    await page.goto('/optik-okuma/');
    const key = Array.from({ length: 100 }, (_, i) => LET[(i * 3 + 1) % 4]).join('');
    // anahtar kâğıdı: bütün cevaplar doğru işaretli olsun diye sample yerine doğrudan çizilir
    const pdf = await page.evaluate(async (k) => {
      const F = await import('/optik-okuma/form.js'); const O = await import('/optik-okuma/logic.js');
      const ppm = 150 / 25.4, mk = () => { const c = F.makeCanvas(Math.round(O.PW * ppm), Math.round(O.PH * ppm)); F.drawForm(c.getContext('2d')!, 100, 4, 'Anahtar', ppm); return c; };
      const keyC = mk(), x = keyC.getContext('2d')!;
      for (let q = 0; q < 100; q++) { const b = O.bubble(q, 'ABCDE'.indexOf(k[q])); x.fillStyle = 'rgba(40,42,48,.85)'; x.beginPath(); x.arc(b[0] * ppm, b[1] * ppm, 1.8 * ppm, 0, 7); x.fill(); }
      const st = F.sample(100, 4, k, 77, { rot: -1.3, no: '55' });
      const { getPdfLib } = await import('/assets/js/ba.js'); const PDFLib = await getPdfLib();
      const doc = await PDFLib.PDFDocument.create();
      for (const c of [keyC, st.canvas]) {
        const jpg = await doc.embedJpg(await (await F.toBlob(c, 'image/jpeg', 0.6)).arrayBuffer());
        doc.addPage([595.28, 841.89]).drawImage(jpg, { x: 0, y: 0, width: 595.28, height: 841.89 });
      }
      return { b64: await doc.saveAsBase64(), truth: st.truth as number[] };
    }, key);
    await page.locator('#opt-firstkey').check();
    await page.locator('#drop input[type=file]').setInputFiles({ name: 'tarama.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf.b64, 'base64') });
    await expect(page.locator('#status')).toContainText('İlk sayfa cevap anahtarı olarak alındı', { timeout: 45_000 });
    await expect(page.locator('#opt-key')).toHaveValue(key);
    await expect(page.locator('#rows tr')).toHaveCount(1);
    const e = expected(pdf.truth, key), td = page.locator('#rows tr').first().locator('td');
    await expect(td.nth(1)).toContainText('tarama.pdf · s.2');
    await expect(td.nth(4)).toHaveText(String(e.D));
    await expect(td.nth(5)).toHaveText(String(e.Y));
    await expect(td.nth(6)).toHaveText(String(e.B));
  });

  test('cevap kâğıdı tek sayfalık A4 PDF olarak iner', async ({ page }) => {
    await page.goto('/optik-okuma/');
    await page.locator('#opt-n').fill('60');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#form-pdf').click()]);
    expect(dl.suggestedFilename()).toBe('cevap-kagidi-60-soru.pdf');
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.load(readFileSync((await dl.path())!));
    expect(doc.getPageCount()).toBe(1);
    const { width, height } = doc.getPage(0).getSize();
    expect(Math.round(width)).toBe(595); expect(Math.round(height)).toBe(842);
  });

  test('bozuk PDF ve form olmayan resim anlaşılır biçimde bildirilir', async ({ page }) => {
    await page.goto('/optik-okuma/');
    await page.locator('#drop input[type=file]').setInputFiles(fx('bozuk.pdf'));
    await expect(page.locator('#error')).toContainText('açılamadı');
    await page.locator('#drop input[type=file]').setInputFiles({ name: 'manzara.png', mimeType: 'image/png', buffer: readFileSync(fx('fotoğraf-ş.png')) });
    await expect(page.locator('#rows tr')).toHaveCount(1);
    await expect(page.locator('#rows tr').first()).toContainText('Okunamadı');
    await page.locator('#rows tr').first().click();
    await expect(page.locator('#detail-info')).toContainText('Köşe işaretleri bulunamadı');
  });

  test('ders aralıkları çözülür ve ders bazında puanlanır (logic)', async ({ page }) => {
    await page.goto('/optik-okuma/');
    const r = await page.evaluate(async () => {
      const O = await import('/optik-okuma/logic.js');
      const ok = O.parseSections('Türkçe 1-3\nMatematik: 4–6\n\nFen Bilimleri = 7-8', 10);
      const bad = O.parseSections('Türkçe 1-5\nSosyal 5-7\nİngilizce 9-12\nsaçma satır', 10);
      const ans = 'ABCAB-DD'.split('').map((c) => ({ pick: c === '-' ? -1 : 'ABCDE'.indexOf(c) }));
      const sc = O.scoreSections(ans, 'ABCDDDDA', 4, ok.sections);
      return { ok, bad, sc };
    });
    expect(r.ok.errors).toEqual([]);
    expect(r.ok.sections).toEqual([{ name: 'Türkçe', from: 1, to: 3 }, { name: 'Matematik', from: 4, to: 6 }, { name: 'Fen Bilimleri', from: 7, to: 8 }]);
    expect(r.bad.sections.map((x: { name: string }) => x.name)).toEqual(['Türkçe']);
    expect(r.bad.errors).toHaveLength(3);
    expect(r.bad.errors.join(' ')).toContain('5. soru "Türkçe" dersinde de var');
    expect(r.bad.errors.join(' ')).toContain('soru sayısını (10) aşıyor');
    expect(r.bad.errors.join(' ')).toContain('4. satır anlaşılmadı');
    // Türkçe: 3 doğru; Matematik: A,B okunan / D,D anahtar → 2 yanlış, 1 boş; Fen: D doğru, D≠A yanlış
    expect(r.sc.map((x: { D: number; Y: number; B: number }) => [x.D, x.Y, x.B])).toEqual([[3, 0, 0], [0, 2, 1], [1, 1, 0]]);
    expect(r.sc[1].net).toBe(-0.5);
  });

  test('ders bazında doğru, yanlış, boş ve net tabloda ve CSV’de görünür', async ({ page }) => {
    await page.goto('/optik-okuma/');
    const a = await makeSheet(page, { n: 40, choices: 5, key: KEY40, seed: 303, rot: 0.9, no: '88' });
    await page.locator('#opt-key').fill(KEY40);
    await page.locator('#opt-sections').fill('Türkçe 1-20\nMatematik 21-40');
    await expect(page.locator('#sections-info')).toContainText('Türkçe: 20 soru · Matematik: 20 soru');
    await page.locator('#drop input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: a.buffer });
    await expect(page.locator('#rows tr')).toHaveCount(1, { timeout: 30_000 });
    await expect(page.locator('#thead-row th')).toContainText(['Türkçe net', 'Matematik net']);
    const t = expected(a.truth, KEY40, 1, 20), m = expected(a.truth, KEY40, 21, 40), td = page.locator('#rows tr').first().locator('td');
    await expect(td.nth(9)).toContainText(fmt(t.D - t.Y / 4));
    await expect(td.nth(9)).toContainText(`${t.D}D ${t.Y}Y ${t.B}B`);
    await expect(td.nth(10)).toContainText(`${m.D}D ${m.Y}Y ${m.B}B`);
    await page.locator('#rows tr').first().click();
    await expect(page.locator('#detail-sections tbody tr')).toHaveCount(2);
    await expect(page.locator('#detail-sections tbody tr').nth(1)).toContainText('21–40');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#csv').click()]);
    const lines = readFileSync((await dl.path())!, 'utf8').replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(lines[0]).toContain('Puan;Türkçe Doğru;Türkçe Yanlış;Türkçe Boş;Türkçe Net;Matematik Doğru;Matematik Yanlış;Matematik Boş;Matematik Net;Kontrol');
    expect(lines[1]).toContain(`;${t.D};${t.Y};${t.B};${fmt(t.D - t.Y / 4)};${m.D};${m.Y};${m.B};${fmt(m.D - m.Y / 4)};`);
    // hatalı satır uyarı verir, geçerli dersler kalır
    await page.locator('#opt-sections').fill('Türkçe 1-20\nFen 30-60');
    await expect(page.locator('#sections-info')).toContainText('aşıyor');
    await expect(page.locator('#thead-row th')).toContainText(['Türkçe net']);
    await expect(page.locator('#thead-row')).not.toContainText('Fen');
  });

  test('A/B kitapçık: kâğıttaki türe göre ayrı anahtarla puanlanır, tür elle düzeltilebilir', async ({ page }) => {
    const external = trackExternalRequests(page);
    await page.goto('/optik-okuma/');
    const KEYB = KEY40.split('').reverse().join('');
    await page.locator('#opt-booklet').check();
    await expect(page.locator('#key-b-field')).toBeVisible();
    await expect(page.locator('#key-a-label')).toContainText('A kitapçığı');
    const a = await makeSheet(page, { n: 40, choices: 5, key: KEY40, seed: 404, rot: 1.2, no: '11', booklet: 'A' });
    const b = await makeSheet(page, { n: 40, choices: 5, key: KEYB, seed: 505, rot: 180.8, no: '22', booklet: 'B' });
    const c = await makeSheet(page, { n: 40, choices: 5, key: KEYB, seed: 606, rot: -0.7, no: '33', booklet: '-' });
    await page.locator('#opt-key').fill(KEY40);
    await page.locator('#opt-key-b').fill(KEYB);
    await page.locator('#drop input[type=file]').setInputFiles([
      { name: 'a.png', mimeType: 'image/png', buffer: a.buffer }, { name: 'b.png', mimeType: 'image/png', buffer: b.buffer }, { name: 'c.png', mimeType: 'image/png', buffer: c.buffer }]);
    await expect(page.locator('#rows tr')).toHaveCount(3, { timeout: 30_000 });
    await expect(page.locator('#thead-row th').nth(9)).toHaveText('Kitapçık');
    for (const [i, s, k, bk] of [[0, a, KEY40, 'A'], [1, b, KEYB, 'B']] as const) {
      const e = expected(s.truth, k), td = page.locator('#rows tr').nth(i).locator('td');
      await expect(td.nth(9)).toHaveText(bk);
      await expect(td.nth(4)).toHaveText(String(e.D));
      await expect(td.nth(5)).toHaveText(String(e.Y));
      await expect(td.nth(6)).toHaveText(String(e.B));
    }
    // türü boş bırakılan kâğıt puanlanmaz, kontrol ister; elle B seçilince B anahtarıyla puanlanır
    const row3 = page.locator('#rows tr').nth(2);
    await expect(row3.locator('td').nth(9)).toHaveText('boş');
    await expect(row3.locator('td').nth(4)).toHaveText('–');
    await expect(row3).toContainText('Kitapçık');
    await row3.click();
    await page.locator('#detail-booklet select').selectOption('B');
    const e3 = expected(c.truth, KEYB);
    await expect(row3.locator('td').nth(4)).toHaveText(String(e3.D));
    await expect(row3.locator('td').nth(9)).toHaveText('B');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#csv').click()]);
    const csv = readFileSync((await dl.path())!, 'utf8');
    expect(csv).toContain('Öğrenci No;Kitapçık;Doğru;Yanlış');
    expect(csv).toContain(';11;A;');
    expect(external).toEqual([]);
  });

  test('A/B kitapçık: ilk iki sayfa iki kitapçığın cevap anahtarı olur; form PDF’inde kitapçık alanı var', async ({ page }) => {
    await page.goto('/optik-okuma/');
    await page.locator('#opt-booklet').check();
    const KEYB = KEY40.split('').reverse().join('');
    const pdf = await page.evaluate(async ([ka, kb]) => {
      const F = await import('/optik-okuma/form.js'); const O = await import('/optik-okuma/logic.js');
      const ppm = 150 / 25.4;
      const keySheet = (k: string, bk: number) => {
        const c = F.makeCanvas(Math.round(O.PW * ppm), Math.round(O.PH * ppm)), x = c.getContext('2d')!;
        F.drawForm(x, 40, 5, 'Anahtar', ppm, { booklet: true });
        const dot = (p: number[]) => { x.fillStyle = 'rgba(40,42,48,.85)'; x.beginPath(); x.arc(p[0] * ppm, p[1] * ppm, 1.8 * ppm, 0, 7); x.fill(); };
        for (let q = 0; q < 40; q++) dot(O.bubble(q, 'ABCDE'.indexOf(k[q])));
        dot(O.bookletBubble(bk));
        return c;
      };
      const st = F.sample(40, 5, kb, 909, { rot: 0.6, no: '7', booklet: 'B' });
      const { getPdfLib } = await import('/assets/js/ba.js'); const PDFLib = await getPdfLib();
      const doc = await PDFLib.PDFDocument.create();
      // B anahtarı önce gelse de doğru kutuya yazılmalı
      for (const c of [keySheet(kb, 1), keySheet(ka, 0), st.canvas]) {
        const jpg = await doc.embedJpg(await (await F.toBlob(c, 'image/jpeg', 0.7)).arrayBuffer());
        doc.addPage([595.28, 841.89]).drawImage(jpg, { x: 0, y: 0, width: 595.28, height: 841.89 });
      }
      return { b64: await doc.saveAsBase64(), truth: st.truth as number[] };
    }, [KEY40, KEYB]);
    await page.locator('#opt-firstkey').check();
    await page.locator('#drop input[type=file]').setInputFiles({ name: 'ab.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf.b64, 'base64') });
    await expect(page.locator('#status')).toContainText('İlk sayfalar cevap anahtarı olarak alındı', { timeout: 45_000 });
    await expect(page.locator('#opt-key')).toHaveValue(KEY40);
    await expect(page.locator('#opt-key-b')).toHaveValue(KEYB);
    await expect(page.locator('#rows tr')).toHaveCount(1);
    const e = expected(pdf.truth, KEYB), td = page.locator('#rows tr').first().locator('td');
    await expect(td.nth(4)).toHaveText(String(e.D));
    await expect(td.nth(9)).toHaveText('B');
    // form çizim listesinde kitapçık alanı yalnızca seçenek açıkken bulunur
    const prims = await page.evaluate(async () => {
      const O = await import('/optik-okuma/logic.js');
      const has = (o?: { booklet: boolean }) => O.formPrims(40, 5, '', o).some((p: { s?: string }) => p.s === 'KİTAPÇIK');
      return [has(), has({ booklet: true })];
    });
    expect(prims).toEqual([false, true]);
  });
  test('kontrol kuyruğu: şüpheli sorular klavyeyle karara bağlanır, geri alınabilir', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/optik-okuma/');
    await page.locator('#demo').click();
    await expect(page.locator('#rows tr')).toHaveCount(3);
    const btn = page.locator('#review');
    await expect(btn).toBeVisible();
    const total = Number(/\((\d+)\)/.exec((await btn.textContent())!)![1]);
    expect(total).toBeGreaterThanOrEqual(1);
    await expect(page.locator('#queue-warn')).toContainText(`${total} soru`);
    await btn.click();
    const panel = page.locator('#review-panel');
    await expect(panel).toBeFocused();
    await expect(page.locator('#rv-info')).toContainText('18. soru · çift işaret');
    await expect(page.locator('#rv-canvas')).toBeVisible();
    await expect(panel).toHaveAttribute('aria-busy', 'false');
    await page.keyboard.press('b');
    await expect(page.locator('#rows tr').nth(0)).toContainText('Temiz');
    await expect(page.locator('#rv-info')).toContainText(`${total - 1} soru kaldı`.replace(/^0 soru kaldı/, 'Kuyruk boş'));
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#rows tr').nth(0)).toContainText('1 soru kontrol');
    for (let i = 0; i < total; i++) { await expect(panel).toHaveAttribute('aria-busy', 'false'); await page.keyboard.press('Enter'); }
    await expect(page.locator('#rv-info')).toContainText(`Kuyruk boş. ${total} soru karara bağlandı.`);
    await expect(page.locator('#queue-warn')).toBeHidden();
    await expect(page.locator('#t-flag')).toHaveText('0');
    // çift işaret okunduğu gibi bırakıldı: geçersiz sayılır
    await page.locator('#rows tr').nth(0).click();
    await expect(page.locator('#flags .oo-flag').first()).toContainText('18. soru · elle düzeltildi');
    await page.keyboard.press('Escape');
    expect(errors).toEqual([]);
  });

  test('sabit sütunlu TXT/DAT: düzen çözülür, satırlar doğru genişlikte iner', async ({ page }) => {
    await page.goto('/optik-okuma/');
    const r = await page.evaluate(async () => {
      const O = await import('/optik-okuma/logic.js');
      const L = O.parseLayout('sira:3\nno0:6\nkitapçık\nboşluk:2\ncevaplar:6\nsabit:#\nfoo');
      const rec = { no: '1042', booklet: 'B', answers: [{ pick: 0 }, { pick: -1 }, { pick: -2 }, { pick: 4 }] };
      return { errors: L.errors, line: O.fixedLine(L.fields, rec, 7), noLine: O.fixedLine(O.parseLayout('no:6').fields, { no: '12?4' }, 1) };
    });
    expect(r.errors).toEqual(['7. satır anlaşılamadı: "foo".']);
    expect(r.line).toBe('007001042B  A *E  #');
    expect(r.noLine).toBe('12 4  ');
    await page.locator('#demo').click();
    await expect(page.locator('#rows tr')).toHaveCount(3);
    await page.locator('#fixed summary').click();
    await page.locator('#opt-layout').fill('no0:6\nkitapcik\ncevaplar');
    await expect(page.locator('#layout-info')).toContainText('Satır uzunluğu 47 karakter');
    await expect(page.locator('#layout-preview')).toContainText('001042');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#fixed-dat').click()]);
    expect(dl.suggestedFilename()).toBe('optik-sonuclar.dat');
    const lines = readFileSync((await dl.path())!, 'utf8').split('\r\n').filter(Boolean);
    expect(lines).toHaveLength(3);
    expect(lines[0].startsWith('001042')).toBe(true);
    for (const l of lines) expect(l).toHaveLength(47);
    expect(lines[0][6 + 1 + 17]).toBe('*'); // 18. soru çift işaret
  });

  test('tarama klasörü izlenir: klasöre düşen yeni kâğıt kendiliğinden okunur', async ({ page }) => {
    // Chrome'un klasör seçicisini taklit eden sahte dizin: dosyalar window.__files dizisinden gelir
    await page.addInitScript(() => {
      const w = window as any; w.__files = [];
      w.__files.push(new File([new Uint8Array([1, 2, 3])], 'eski.png', { type: 'image/png', lastModified: 1 }));
      w.showDirectoryPicker = async () => ({
        name: 'Taramalar',
        async *entries() { for (const f of w.__files) yield [f.name, { kind: 'file', getFile: async () => f }]; },
      });
    });
    await page.goto('/optik-okuma/');
    await expect(page.locator('#watch-box')).toBeVisible();
    await page.locator('#watch').click();
    await expect(page.locator('#watch-status')).toContainText('zaten bulunan 1 dosya atlandı');
    await expect(page.locator('#watch')).toHaveText('İzlemeyi durdur');
    await page.evaluate(async () => {
      const F = await import('/optik-okuma/form.js');
      const s = F.sample(20, 5, 'ABCDEABCDEABCDEABCDE', 5, { no: '777', name: 'Deniz' });
      const blob: Blob = await new Promise((r) => s.canvas.toBlob((b: Blob) => r(b), 'image/png'));
      (window as any).__files.push(new File([blob], 'tarama-001.png', { type: 'image/png', lastModified: Date.now() }));
    });
    await expect(page.locator('#rows tr')).toHaveCount(1, { timeout: 15_000 });
    await expect(page.locator('#rows tr').nth(0)).toContainText('777');
    await expect(page.locator('#watch-status')).toContainText('1 yeni dosya okundu');
    await page.locator('#watch').click();
    await expect(page.locator('#watch-status')).toHaveText('İzleme durduruldu.');
  });
  test('120 soruluk sık düzen okunur; öğrenciye özel formda basılı numara okunur', async ({ page }) => {
    await page.goto('/optik-okuma/');
    const r = await page.evaluate(async () => {
      const O = await import('/optik-okuma/logic.js'), F = await import('/optik-okuma/form.js');
      const key = Array.from({ length: 120 }, (_, i) => 'ABCDE'[(i * 7) % 5]).join('');
      const out: any[] = [];
      for (const [n, opts] of [[120, { seed: 3, rot: 1.2 }], [40, { seed: 9, student: { name: 'Elif Kaya', no: '2048', cls: '12-A' } }]] as any) {
        const s = F.sample(n, 5, key.slice(0, n), opts.seed, opts), c = s.canvas, x = c.getContext('2d');
        const d = x.getImageData(0, 0, c.width, c.height).data, g = new Uint8Array(c.width * c.height);
        for (let i = 0, j = 0; i < d.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
        const p = O.readPage(g, c.width, c.height, null);
        const wrong = p.ok ? p.answers.filter((a: any, i: number) => a.pick !== s.truth[i]).length : -1;
        out.push({ ok: p.ok, n: p.n, cfgOk: p.cfgOk, wrong, no: p.no });
      }
      // kişiye özel PDF: öğrenci başına bir sayfa
      const pdf = await F.studentFormsPdf(20, 5, 'Deneme', [{ name: 'A', no: '1' }, { name: 'B', no: '2' }, { name: 'C', no: '3' }]);
      out.push((await pdf.text()).match(/\/Count (\d+)/)![1]);
      return out;
    });
    expect(r[0]).toMatchObject({ ok: true, n: 120, cfgOk: true, wrong: 0 });
    expect(r[1]).toMatchObject({ ok: true, n: 40, wrong: 0, no: '2048' });
    expect(r[2]).toBe('3');
  });
});
