import { test, expect } from '@playwright/test';
import { trackExternalRequests } from './helpers';

const KEY = 'ABCDEEDCBAABCDEEDCBA'; // 20 soru

test.describe('Optik Okuma cevap dökümü ve yeni şablonlar', () => {
  test('soru soru döküm, saklanan kâğıt görüntüsü, görüntü yedeğe girmez ve silinir', async ({ page }) => {
    const external = trackExternalRequests(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/optik-okuma/kurum/');
    await page.locator('#st-file').setInputFiles({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('No;Ad Soyad;Sınıf\n101;Elif Kaya;12-A\n') });
    await expect(page.locator('#st-rows tr')).toHaveCount(1);
    await page.locator('#tab-sinav').click();
    await page.locator('#ex-new').click();
    await page.locator('#ex-ad').fill('Döküm Denemesi');
    await page.locator('#ex-n').fill('20');
    await page.locator('#ex-sections').fill('Türkçe 1-10\nMatematik 11-20');
    await page.locator('#ex-keyA').fill(KEY);
    await page.locator('#ex-more-kazanim summary').click();
    await page.locator('#ex-kazanim').fill('1-10: T.1\n11-20: M.1');
    await page.locator('#ex-more-iptal summary').click();
    await page.locator('#ex-iptal').fill('3');
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('kaydedildi');

    const r = await page.evaluate(async (key) => {
      const F = await import('/optik-okuma/form.js');
      const s = F.sample(20, 5, key, 9, { no: '101', name: 'Elif', dbl: 6 });
      return { b64: s.canvas.toDataURL('image/png').split(',')[1], truth: s.truth };
    }, KEY);
    await page.locator('#tab-okuma').click();
    await page.locator('#rd-keep').check();
    await page.locator('#rd-drop input[type=file]').setInputFiles({ name: 'k.png', mimeType: 'image/png', buffer: Buffer.from(r.b64, 'base64') });
    await expect(page.locator('#rd-rows tr')).toHaveCount(1, { timeout: 30_000 });
    await expect.poll(() => page.evaluate(async () => { const a = await (await import('/optik-okuma/kurum/db.js')).all('sonuc'); return a[0] && a[0].gorsel instanceof Blob; })).toBe(true);
    // ayar sayfa yenilense de kalır
    await page.reload();
    await expect(page.locator('#rd-keep')).toBeChecked();

    await page.locator('#tab-sonuc').click();
    await page.locator('#rs-rows button', { hasText: 'Döküm' }).click();
    const box = page.locator('.kp-dokum');
    await expect(box).toBeVisible();
    await expect(box.locator('tbody tr')).toHaveCount(20);
    const row = (q: number) => box.locator('tbody tr').nth(q - 1);
    await expect(row(3).locator('td').last()).toHaveText('İptal');
    await expect(row(7).locator('td').last()).toHaveText('Geçersiz');
    await expect(row(1)).toContainText('Türkçe'); await expect(row(1)).toContainText('T.1'); await expect(row(15)).toContainText('M.1');
    const want = (q: number) => { const p = r.truth[q - 1]; return p === -1 ? 'Boş' : 'ABCDE'[p] === KEY[q - 1] ? 'Doğru' : 'Yanlış'; };
    for (const q of [1, 2, 10, 20]) await expect(row(q).locator('td').last()).toHaveText(want(q));
    await expect(box.locator('img')).toBeVisible();
    // sonuç kâğıdın üstüne çizilir: yeşil (doğru) ve kırmızı (yanlış) halkalar
    await expect(box.locator('img')).toHaveAttribute('data-isaretli', '1');
    const col = await box.locator('img').evaluate(async (im: HTMLImageElement) => {
      await im.decode(); const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
      const x = c.getContext('2d')!; x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let g = 0, r = 0;
      for (let i = 0; i < d.length; i += 4) { if (d[i + 1] > 120 && d[i] < 90 && d[i + 2] < 120) g++; if (d[i] > 180 && d[i + 1] < 90 && d[i + 2] < 90) r++; }
      return { g, r };
    });
    const nWrong = r.truth.filter((p: number, i: number) => p >= 0 && i !== 2 && 'ABCDE'[p] !== KEY[i]).length;
    expect(col.g).toBeGreaterThan(50);
    if (nWrong) expect(col.r).toBeGreaterThan(20);
    // yedek görüntüsüz
    const bk = await page.evaluate(async () => (await import('/optik-okuma/kurum/db.js')).backup());
    expect(bk.sonuc.length).toBe(1); expect('gorsel' in bk.sonuc[0]).toBe(false); expect('gorselGeo' in bk.sonuc[0]).toBe(false);
    // yazdırma: gizli çerçeve oluşur (yazdırma penceresi açılmadan)
    await page.evaluate(() => { (window as any).__p = 0; const o = HTMLIFrameElement.prototype; const d = Object.getOwnPropertyDescriptor(o, 'contentWindow')!; Object.defineProperty(o, 'contentWindow', { get() { const w = d.get!.call(this); if (w) w.print = () => { (window as any).__p++; }; return w; } }); });
    await box.getByRole('button', { name: 'Dökümü yazdır' }).click();
    await expect.poll(() => page.evaluate(() => (window as any).__p)).toBe(1);
    // görüntüyü sil
    await box.getByRole('button', { name: 'Görüntüyü sil' }).click();
    await expect(page.locator('#kp-status')).toContainText('kâğıt görüntüsü silindi');
    expect(await page.evaluate(async () => { const a = await (await import('/optik-okuma/kurum/db.js')).all('sonuc'); return 'gorsel' in a[0]; })).toBe(false);
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('ALES, DGS ve YDS şablonları; başvuru sınavlarında tahmini puan verilmez', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    await page.locator('#tab-sinav').click();
    await page.locator('#ex-new').click();
    await page.locator('#ex-tpl').selectOption('ales');
    await expect(page.locator('#ex-n')).toHaveValue('100');
    await expect(page.locator('#ex-sections')).toHaveValue('Sayısal 1-50\nSözel 51-100');
    await expect(page.locator('#ex-score')).toHaveValue('ales-ea');
    await page.locator('#ex-tpl').selectOption('yds');
    await expect(page.locator('#ex-n')).toHaveValue('80');
    await expect(page.locator('#ex-penalty')).toHaveValue('0');
    const p = await page.evaluate(async () => {
      const S = await import('/optik-okuma/kurum/sablon.js');
      const ales = S.scoreOf('ales-ea', { sayisal: 50, sozel: 50 }, await S.loadParams('ales-ea'));
      const ales0 = S.scoreOf('ales-say', { sayisal: 25, sozel: 0 }, await S.loadParams('ales-say'));
      const dgs = S.scoreOf('dgs-say', { sayisal: 10, sozel: 5 }, await S.loadParams('dgs-say'));
      const yds = S.scoreOf('yds', { yds: 60 }, await S.loadParams('yds'));
      return { ales, ales0, dgs, yds };
    });
    // ALES ve DGS'de puan sabit eşikle karşılaştırıldığı için kalibre edilmemiş tahmin gösterilmez, yalnızca net verilir
    expect([p.ales, p.ales0, p.dgs]).toEqual([null, null, null]);
    expect(p.yds).toBe(75);
  });
});
