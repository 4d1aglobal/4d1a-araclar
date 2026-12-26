import { test, expect, Page } from '@playwright/test';
import { trackExternalRequests } from './helpers';

const REL = 'https://github.com/4d1aglobal/4d1a-araclar/releases/download/optik-v1.0.0/';
const dosya = (ad: string) => ({ url: REL + ad, boyut: 90 * 1048576, sha256: 'a'.repeat(64) });
const surum = (o: any = {}) => ({
  surum: '1.0.0', tarih: '2026-12-26', imzali: { windows: false, mac: false },
  dosyalar: { windows: dosya('kur.exe'), macArm: dosya('arm.dmg'), macIntel: dosya('intel.dmg') }, ...o,
});
const mock = (page: Page, body: any) => page.route('**/indir/surum.json', (r) => r.fulfill({ json: body }));

test.describe('Optik Okuma indirme sayfası', () => {
  test('dosya yokken düğmeler etkin değil, sayfa taslak ve dışarı istek yok', async ({ page }) => {
    const external = trackExternalRequests(page);
    await mock(page, { surum: null, dosyalar: {} });
    await page.goto('/optik-okuma/indir/');
    await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
    await expect(page.locator('#in-surum')).toContainText('hazırlanıyor');
    await expect(page.locator('[data-dosya] a[href]')).toHaveCount(0);
    expect(external).toEqual([]);
  });

  test('sürüm bilgisi gelince düğmeler, boyut ve özet dolar', async ({ page }) => {
    await mock(page, surum());
    await page.goto('/optik-okuma/indir/');
    await expect(page.locator('[data-dosya=windows] a')).toHaveAttribute('href', REL + 'kur.exe');
    await expect(page.locator('[data-dosya=macArm] a')).toHaveAttribute('href', REL + 'arm.dmg');
    await expect(page.locator('[data-dosya=macIntel] a')).toHaveAttribute('href', REL + 'intel.dmg');
    await expect(page.locator('[data-dosya=windows] .in-meta')).toContainText('90 MB');
    await expect(page.locator('#in-surum')).toHaveText('Sürüm 1.0.0 · 26 Aralık 2026');
    await expect(page.locator('[data-imzasiz=windows]')).toBeVisible();
  });

  test('imzalı sürümde uyarı kalkar; yabancı adres ve özetsiz dosya bağlanmaz', async ({ page }) => {
    await mock(page, surum({ imzali: { windows: true, mac: false }, dosyalar: { windows: { ...dosya('x'), url: 'https://example.com/kur.exe' }, macArm: { ...dosya('arm.dmg'), sha256: '' }, macIntel: dosya('intel.dmg') } }));
    await page.goto('/optik-okuma/indir/');
    await expect(page.locator('[data-dosya] a[href]')).toHaveCount(1);
    await expect(page.locator('[data-imzasiz=windows]')).toBeHidden();
    await expect(page.locator('[data-imzasiz=mac]')).toBeVisible();
  });

  for (const [ad, platform, ua, beklenen] of [
    ['Windows', 'Win32', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', '#os-windows'],
    ['Mac', 'MacIntel', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', '#os-mac'],
    ['telefon', 'iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', null],
  ] as const) {
    test(`${ad}: doğru kart öne çıkar`, async ({ page }) => {
      await page.addInitScript(([p, u]) => {
        for (const [k, v] of [['platform', p], ['userAgent', u], ['userAgentData', undefined]]) Object.defineProperty(navigator, k as string, { get: () => v });
      }, [platform, ua]);
      await page.goto('/optik-okuma/indir/');
      await expect(page.locator('#in-surum')).toBeVisible();
      await expect(page.locator('.in-os.is-mine')).toHaveCount(beklenen ? 1 : 0);
      if (beklenen) await expect(page.locator(beklenen)).toHaveClass(/is-mine/);
    });
  }

  test('360 pikselde yatay taşma yok', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mock(page, surum());
    await page.goto('/optik-okuma/indir/');
    await expect(page.locator('[data-dosya=windows] a')).toHaveAttribute('href', /kur/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
});
