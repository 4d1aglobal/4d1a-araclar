import { test, expect } from '@playwright/test';
import { trackExternalRequests } from './helpers';

const URL = '/optik-okuma/fiyat/';

test.describe('Optik Okuma satış ve fiyat sayfası', () => {
  test('taslak: noindex, uydurma fiyat yok, görseller yüklenir, dışarı istek yok', async ({ page }) => {
    const external = trackExternalRequests(page);
    await page.goto(URL);
    await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
    await expect(page.locator('#fy-rows td')).toHaveText(['Fiyat belirleniyor', 'Fiyat belirleniyor', 'Fiyat belirleniyor', 'Fiyat belirleniyor', 'Teklif verilir']);
    expect(await page.locator('main').innerText()).not.toMatch(/\d\s*(₺|TL\b)/);
    for (const img of await page.locator('main img').all()) {
      await img.scrollIntoViewIfNeeded();
      await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.naturalWidth)).toBeGreaterThan(0);
    }
    expect(external).toEqual([]);
  });

  test('öğrenci sayısı doğru basamağı işaretler ve WhatsApp mesajına girer', async ({ page }) => {
    await page.goto(URL);
    const mine = page.locator('#fy-rows tr.is-mine th'), n = page.getByLabel('Öğrenci sayınız');
    await expect(mine).toHaveCount(0);
    for (const [v, t] of [['100', '100 öğrenciye kadar'], ['101', '101–250 öğrenci'], ['250', '101–250 öğrenci'], ['1000', '501–1.000 öğrenci'], ['1001', '1.000 öğrenciden fazla']]) {
      await n.fill(v);
      await expect(mine).toHaveText([t]);
      await expect(page.locator('#fy-out')).toHaveText(`Size uyan lisans: ${t}`);
    }
    for (const a of await page.locator('[data-wa]').all()) expect(decodeURIComponent((await a.getAttribute('href'))!)).toContain('Öğrenci sayımız: 1001.');
    for (const v of ['0', 'yüz', '-5']) {
      await n.fill(v);
      await expect(mine).toHaveCount(0);
      await expect(page.locator('#fy-out')).toHaveText('Öğrenci sayısını rakamla yazın.');
    }
  });

  test('360 pikselde yatay taşma yok', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(URL);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
});
