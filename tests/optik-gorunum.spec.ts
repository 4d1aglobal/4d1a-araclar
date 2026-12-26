import { test, expect, type Page } from '@playwright/test';

// Kurum panelinin bütün sekmelerinde ortak olan görünüm: sekme çubuğu, koyu görünüm, telefon genişliği.
const URL = '/optik-okuma/kurum/';
const TABS = ['ogrenci', 'sinav', 'kitapcik', 'salon', 'form', 'okuma', 'sonuc', 'analiz', 'aktar', 'kurum'];

/** Öğenin yazı renginin, altındaki ilk dolu zemine karşı WCAG kontrast oranı. */
const contrast = (page: Page, sel: string) => page.locator(sel).evaluate((el) => {
  const rgb = (c: string) => (c.match(/[\d.]+/g) || []).map(Number);
  const lum = (c: number[]) => { const [r, g, b] = c.slice(0, 3).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  let a: Element | null = el, bg = [255, 255, 255];
  while (a) { const c = rgb(getComputedStyle(a).backgroundColor); if (c.length === 3 || c[3] === 1) { bg = c; break; } a = a.parentElement; }
  const x = lum(rgb(getComputedStyle(el).color)), y = lum(bg);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`kurum paneli: ${scheme} görünümde seçili sekme ve kontrol listesi okunur (AA)`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.goto(URL);
    await page.click('#kg-load');
    await expect(page.locator('#kp-status')).toContainText('Örnek veriler yüklendi');
    await page.click('#tab-salon');
    expect(await contrast(page, '#tab-salon')).toBeGreaterThanOrEqual(4.5);
    await expect(page.locator('.kp-cl-bilgi').first()).toBeVisible();
    expect(await contrast(page, '.kp-cl-bilgi >> nth=0')).toBeGreaterThanOrEqual(4.5);
  });
}

test('kurum paneli: telefonda sekmeler tek satır, seçilen sekme görünür, sayfa yana taşmaz', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(URL);
  for (const t of TABS) {
    await page.locator(`#tab-${t}`).click();
    await expect(page.locator(`#p-${t}`)).toBeVisible();
    const r = await page.evaluate((id) => {
      const b = document.querySelector('.kp-tabs')!.getBoundingClientRect(), x = document.getElementById(id)!.getBoundingClientRect();
      return { h: b.height, left: x.left, right: x.right, over: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    }, `tab-${t}`);
    expect(r.h, t).toBeLessThan(70);
    expect(r.left, t).toBeGreaterThanOrEqual(0);
    expect(r.right, t).toBeLessThanOrEqual(360);
    expect(r.over, t).toBeLessThanOrEqual(0);
  }
});

test('kurum paneli: sekmeler Home, End ve oklarla gezilir; sayfa yenilenince aynı bölüm açılır', async ({ page }) => {
  await page.goto(URL);
  await page.locator('#tab-ogrenci').focus();
  await page.keyboard.press('End');
  await expect(page.locator('#tab-kurum')).toBeFocused();
  await expect(page.locator('#p-kurum')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#tab-ogrenci')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Home');
  await expect(page.locator('#tab-ogrenci')).toBeFocused();
  await page.click('#tab-okuma');
  await expect(page).toHaveURL(/#okuma$/);
  await page.reload();
  await expect(page.locator('#p-okuma')).toBeVisible();
  await expect(page.locator('#p-ogrenci')).toBeHidden();
});

test('kurum paneli: uzun listenin altından sekme değişince yeni bölüm baştan görünür, eski bildirim kalmaz', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(URL);
  await page.click('#kg-load');
  await expect(page.locator('#kp-status')).toContainText('Örnek veriler yüklendi');
  await page.click('#tab-analiz');
  await expect(page.locator('#kp-status')).toHaveText('');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
  await page.locator('#tab-sonuc').click();
  await expect.poll(() => page.evaluate(() => {
    const bar = document.querySelector('.kp-tabs')!.getBoundingClientRect(), s = document.querySelector('#p-sonuc')!.getBoundingClientRect();
    return s.top >= bar.bottom - 1 && s.top < window.innerHeight / 2;
  })).toBe(true);
});
