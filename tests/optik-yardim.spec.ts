import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(__dirname, '../web/optik-okuma/kurum');
const URL_ = '/optik-okuma/kurum/';

test.describe('Optik Okuma kurum paneli yardımı', () => {
  test('metinlerde geçen düğme ve alan adları panelde aynen bulunur', async ({ page }) => {
    await page.goto(URL_);
    const list = await page.evaluate(async () => (await import(new URL('yardim-metin.js', location.href).href)).KONULAR);
    const kaynak = readdirSync(DIR).filter((f) => /\.(js|html)$/.test(f) && !f.startsWith('yardim')).map((f) => readFileSync(join(DIR, f), 'utf8')).join('\n').replace(/\\'/g, "'");
    const eksik: string[] = [], ids = new Set<string>();
    for (const k of list) {
      expect(ids.has(k.id), k.id).toBe(false); ids.add(k.id);
      await expect(page.locator(`#tab-${k.tab}`), k.id).toHaveCount(1);
      const metin = [...(k.adim || []), ...(k.metin || []), k.not || ''].join(' ');
      expect((metin.match(/\*\*/g) || []).length % 2, k.id).toBe(0);
      for (const m of metin.matchAll(/\*\*(.+?)\*\*/g)) if (!kaynak.includes(m[1])) eksik.push(`${k.id}: ${m[1]}`);
    }
    expect(eksik).toEqual([]);
  });

  test('günlük dille yazılan aramalar doğru konuyu en başta getirir', async ({ page }) => {
    await page.goto(URL_);
    const beklenen: Record<string, string> = {
      'karneyi veliye nasıl gönderirim': 'veliye-gonder', 'KARNE yazdır': 'karne-bas', 'kose isaretleri': 'kose-bulunamadi', 'kağıt okunmuyor': 'kose-bulunamadi',
      'aynı numara': 'numara-cakisma', 'whatsapp': 'veliye-gonder', 'soru iptal': 'anahtar-degisti', 'excel listesi': 'ogrenci-listesi', 'yedek': 'yedek-al',
      'kvkk': 'gizlilik', 'veriler silindi': 'veri-kayip', 'yayınevi formu': 'baska-form', 'puan yok': 'net-yok', 'köprü': 'kopru-yok', 'itiraz': 'itiraz',
    };
    const sonuc = await page.evaluate(async (qs) => {
      const { ara } = await import(new URL('yardim-metin.js', location.href).href);
      return Object.fromEntries(qs.map((q) => [q, (ara(q) || [])[0]?.id]));
    }, Object.keys(beklenen));
    expect(sonuc).toEqual(beklenen);
  });

  test('açılır, aranır, bölüme götürür, klavyeyle kapanır ve paneli kilitlemez', async ({ page }) => {
    const errors: string[] = []; page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(URL_);
    const y = page.getByRole('complementary', { name: 'Yardım' });
    await expect(page.locator('#yardim')).toBeHidden();
    await page.locator('#yardim-ac').click();
    await expect(y).toBeVisible();
    await expect(page.locator('#yardim-ara')).toBeFocused();
    await expect(y.getByText('Adım adım: listeden karneye')).toBeVisible();
    await expect(y.locator('[data-konu=lisans]')).toHaveCount(await page.locator('#ku-lic-form').count() ? 1 : 0);
    await page.locator('#yardim-ara').fill('soluk işaret');
    const ilk = y.locator('.yd-konu').first();
    await expect(ilk).toHaveAttribute('open', '');
    await ilk.getByRole('button', { name: 'Okuma bölümüne git' }).click();
    await expect(page.locator('#p-okuma')).toBeVisible();
    await expect(y).toBeVisible(); // geniş ekranda yardım açık kalır, panelde çalışılır
    await page.locator('#yardim-ara').fill('zzzqqq');
    await expect(y).toContainText('konu bulunamadı');
    await page.locator('#yardim-ara').fill('');
    await expect(y).toContainText('Şu anki bölüm: Okuma');
    await page.keyboard.press('Escape');
    await expect(page.locator('#yardim')).toBeHidden();
    await expect(page.locator('#yardim-ac')).toBeFocused();
    await page.keyboard.press('F1');
    await expect(y).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('telefonda tam ekran açılır, taşma yok; bölüme gidince kapanır', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(URL_);
    await page.locator('#yardim-ac').click();
    const w = await page.locator('#yardim').evaluate((e) => [e.getBoundingClientRect().width, e.scrollWidth, document.documentElement.scrollWidth]);
    expect(w).toEqual([360, 360, 360]);
    await page.locator('#yardim-ara').fill('yedek');
    await page.locator('#yardim .yd-git').first().click();
    await expect(page.locator('#yardim')).toBeHidden();
    await expect(page.locator('#p-kurum')).toBeVisible();
  });
});
