import { test, expect, type Page } from '@playwright/test';

const KEY20 = 'ABCDEABCDEABCDEABCDE';
async function ac(page: Page) { await page.goto('/optik-okuma/kurum/'); await page.locator('#kg-hide').click(); }
async function yeniSinav(page: Page, ad: string, key: string) {
  await page.locator('#tab-sinav').click(); await page.locator('#ex-new').click();
  await page.locator('#ex-ad').fill(ad); await page.locator('#ex-n').fill('20'); await page.locator('#ex-keyA').fill(key);
}

test.describe('Optik Okuma kurum paneli: sınav, öğrenci ve salon ekranları', () => {
  test('yazılan anahtar soru kaydırmadan okunur (saf işlev)', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const { parseKey } = await import('/optik-okuma/kurum/analiz.js');
      return ['ABC DE', '1-A 2-B 3)C 4.D 5 E', '1. A\n2. \n3. C', '3-C 1-A 2-B', 'ABFCD', '1-A 2-X 3-B', 'Türkçe: ABCD\nMatematik: EDCB', 'A-CD', ''].map((t) => parseKey(t));
    });
    expect(r.map((x: { key: string }) => x.key)).toEqual(['ABCDE', 'ABCDE', 'A-C', 'ABC', 'AB-CD', 'A-B', 'ABCDEDCB', 'A-CD', '']);
    expect(r[4].atlanan).toEqual(['F']); expect(r[5].atlanan).toEqual(['X']); expect(r[0].atlanan).toEqual([]);
  });

  test('anahtar önizlemesi klavye ve düğmeyle düzeltilir; sınavda olmayan şık kaydedilmez; liste durumu gösterir', async ({ page }) => {
    await ac(page); await yeniSinav(page, 'Deneme 3', KEY20.slice(0, 19));
    await expect(page.locator('#ex-keyA-info')).toContainText('19 / 20 soru girildi. Soru sayısıyla aynı olmalı: 1 cevap eksik.');
    const kutu = page.locator('#ex-keygrid .kp-key5 button');
    await expect(kutu).toHaveCount(20);
    await kutu.nth(2).click(); await page.keyboard.press('e');
    await expect(page.locator('#ex-keyA')).toHaveValue('ABEDEABCDEABCDEABCD');
    await expect(kutu.nth(3)).toBeFocused();
    await page.keyboard.press('End');
    await page.locator('#ex-keygrid [data-set=B]').click();
    await expect(page.locator('#ex-keyA')).toHaveValue('ABEDEABCDEABCDEABCDB');
    await page.locator('#ex-choices').selectOption('4');
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-error')).toContainText('Sınav kaydedilmedi. Cevap anahtarında 3. soru E; sınav 4 şıklı.');
    await page.locator('#ex-choices').selectOption('5');
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('"Deneme 3" kaydedildi.');
    await expect(page.locator('#ex-rows tr')).toContainText('Tamam');
  });

  test('sınav kopyalanır; kaydedilmemiş form sorulmadan kapanmaz', async ({ page }) => {
    await ac(page); await yeniSinav(page, 'Deneme 3', KEY20);
    await page.locator('#ex-sections').fill('Türkçe 1-10\nMatematik 11-20');
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('kaydedildi');
    await page.locator('#ex-rows button', { hasText: 'Kopyala' }).click();
    await expect(page.locator('#ex-ad')).toHaveValue('Deneme 4');
    await expect(page.locator('#ex-keyA')).toHaveValue('');
    await expect(page.locator('#ex-sections')).toHaveValue('Türkçe 1-10\nMatematik 11-20');
    page.once('dialog', (d) => { expect(d.message()).toContain('kaydedilmedi'); d.dismiss(); });
    await page.locator('#ex-cancel').click();
    await expect(page.locator('#ex-form')).toBeVisible();
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#ex-rows tr')).toHaveCount(2);
    await expect(page.locator('#ex-rows tr', { hasText: 'Deneme 4' })).toContainText('Girilmedi');
    await expect(page.locator('#ex-rows tr', { hasText: 'Deneme 3' })).toContainText('Tamam');
    await page.locator('#ex-cancel').click(); // değişiklik yok: sormadan kapanır
    await expect(page.locator('#ex-form')).toBeHidden();
  });

  test('salon yerleşimi ekranda listelenir ve sormadan değişmez; veri silmeden vazgeçilebilir; giriş alanları taşmaz', async ({ page }) => {
    await ac(page);
    await page.locator('#st-file').setInputFiles({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('No;Ad Soyad;Sınıf\n1;Ali Kaya;9-A\n2;Ece Ak;9-B\n3;Can Er;9-A\n') });
    await expect(page.locator('#st-rows tr')).toHaveCount(3);
    // yan yana alanlar üst üste binmez
    const [a, b] = await Promise.all(['#st-no', '#st-ad'].map((s) => page.locator(s).boundingBox()));
    expect(a!.x + a!.width).toBeLessThanOrEqual(b!.x); expect(a!.height).toBeGreaterThanOrEqual(44);
    await yeniSinav(page, 'Salonlu', KEY20); await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('kaydedildi');
    await page.locator('#tab-salon').click();
    await expect(page.locator('#kp-status')).toHaveText('');
    await expect(page.locator('#sl-info')).toContainText('henüz yerleşim yok');
    await page.locator('#sl-halls').fill('Salon 1: 5'); await page.locator('#sl-place').click();
    await page.locator('#sl-seats summary').click();
    await expect(page.locator('#sl-seats li')).toHaveCount(3);
    const once = await page.locator('#sl-info').textContent();
    page.once('dialog', (d) => { expect(d.message()).toContain('kayıtlı yerleşimi değişecek'); d.dismiss(); });
    await page.locator('#sl-place').click();
    await expect(page.locator('#sl-info')).toHaveText(once!);
    // sekmeye art arda basılınca salon satırı iki kez çizilmez
    await page.evaluate(() => { for (let i = 0; i < 5; i++) document.getElementById('tab-salon')!.click(); });
    await page.waitForTimeout(300); await expect(page.locator('#sl-rows tr')).toHaveCount(1);
    await page.locator('#tab-kurum').click(); await page.locator('#ku-wipe').click();
    await expect(page.locator('#ku-wipe-no')).toBeFocused();
    await page.locator('#ku-wipe-no').click(); await expect(page.locator('#ku-wipe-yes')).toBeHidden();
    await page.locator('#tab-ogrenci').click(); await expect(page.locator('#st-rows tr')).toHaveCount(3);
  });
});
