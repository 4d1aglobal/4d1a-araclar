import { test, expect } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { trackExternalRequests } from './helpers';

const web = join(__dirname, '..', 'web');
const slugs: string[] = JSON.parse(readFileSync(join(__dirname, 'optik-bilgi.json'), 'utf8'));

for (const slug of ['', ...slugs.map((s) => `${s}/`)]) {
  test(`optik bilgi bankası sayfası düzgün: /${slug}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const external = trackExternalRequests(page);
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto(`/optik-okuma/bilgi/${slug}`);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', `https://araclar.4d1a.com/optik-okuma/bilgi/${slug}`);
    for (const ld of await page.locator('script[type="application/ld+json"]').allTextContents()) JSON.parse(ld);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    // site içi bağlantıların hedefi var, sayfa içi bağlantıların kimliği var
    const links = await page.locator('main a').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
    for (const l of links) {
      const u = new URL(l);
      if (u.origin !== new URL(page.url()).origin) continue;
      const f = join(web, decodeURIComponent(u.pathname), u.pathname.endsWith('/') ? 'index.html' : '');
      expect(existsSync(f), `kırık bağlantı: ${l}`).toBe(true);
      if (u.hash) expect(readFileSync(f, 'utf8'), `kimlik yok: ${l}`).toContain(`id="${decodeURIComponent(u.hash.slice(1))}"`);
    }
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('ana sayfa bütün yazıları listeler, site haritasında hepsi var', async ({ page }) => {
  await page.goto('/optik-okuma/bilgi/');
  await expect(page.locator('.bb-cards a')).toHaveCount(slugs.length);
  const harita = readFileSync(join(web, 'sitemap.xml'), 'utf8');
  for (const s of ['', ...slugs.map((x) => `${x}/`)]) expect(harita.split(`<loc>https://araclar.4d1a.com/optik-okuma/bilgi/${s}</loc>`)).toHaveLength(2);
});
