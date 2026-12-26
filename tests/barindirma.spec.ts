import { test, expect } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';

test('sayfalarda kapalı depoya bağlantı ya da "kodu GitHub\'da" ifadesi yok', () => {
  const kalan = (readdirSync('web', { recursive: true }) as string[])
    .filter((p) => p.endsWith('.html') && !p.startsWith('vendor'))
    .filter((p) => /4d1aglobal\/4d1a-araclar|kodu GitHub'da|reviewed on GitHub/.test(readFileSync(`web/${p}`, 'utf8')));
  expect(kalan, 'node scripts/kod-ifadeleri.mjs çalıştırın').toEqual([]);
});

test('hiç açılmamış sayfa çevrimdışıyken bilgi sayfası gösterilir', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  const yanit = await page.goto('/hic-acilmamis-sayfa/');
  expect(yanit!.status()).toBe(200);
  await expect(page.locator('h1')).toBeVisible();
});
