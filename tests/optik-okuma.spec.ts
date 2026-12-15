import { test, expect, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fx, trackExternalRequests } from './helpers';

const LET = 'ABCDE';
type Opts = { n: number; choices: number; key: string; seed: number; rot?: number; no?: string; name?: string; dbl?: number; erase?: boolean };

/** Sayfadaki form.js ile doldurulmuş ve taranmış gibi görünen bir kâğıt üretir. */
async function makeSheet(page: Page, o: Opts) {
  const r = await page.evaluate(async (opts) => {
    const F = await import('/optik-okuma/form.js');
    const s = F.sample(opts.n, opts.choices, opts.key, opts.seed, opts);
    return { png: s.canvas.toDataURL('image/png').split(',')[1], truth: s.truth as number[] };
  }, o);
  return { buffer: Buffer.from(r.png, 'base64'), truth: r.truth };
}
function expected(truth: number[], key: string) {
  let D = 0, Y = 0, B = 0;
  truth.forEach((p, i) => { if (p === -1) B++; else if (p === LET.indexOf(key[i])) D++; else Y++; });
  return { D, Y, B };
}
const KEY40 = 'ABCDEEDCBAABCDEEDCBAABCDEEDCBAABCDEEDCBA';

test.describe('Optik Okuma', () => {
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
});
