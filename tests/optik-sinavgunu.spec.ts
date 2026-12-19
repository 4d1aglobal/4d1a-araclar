import { test, expect } from '@playwright/test';
import { trackExternalRequests } from './helpers';

const KEY = 'ABCDEABCDEABCDEABCDE';

test.describe('Optik Okuma sınav günü kontrol listesi ve yoklama tutanağı', () => {
  test('eksikler işaretlenir, tutanak salon başına bir sayfa iner', async ({ page }) => {
    const external = trackExternalRequests(page);
    await page.goto('/optik-okuma/kurum/');
    await page.locator('#kg-hide').click();
    await page.locator('#st-file').setInputFiles({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('No;Ad Soyad;Sınıf\n101;Elif Kaya;12-A\n102;Mert Yıldız;12-A\n103;Ali Can;12-B\n104;Zeynep Ak;12-B\n105;Deniz Er;12-B\n') });
    await page.locator('#tab-sinav').click(); await page.locator('#ex-new').click();
    await page.locator('#ex-ad').fill('Gün Deneme'); await page.locator('#ex-tarih').fill('2026-12-20'); await page.locator('#ex-n').fill('20');
    await page.locator('#ex-sections').fill('Türkçe 1-10');
    await page.locator('#ex-keyA').fill(KEY.slice(0, 15));
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('kaydedildi');
    await page.locator('#tab-salon').click();
    const list = page.locator('#sg-list');
    await expect(list.locator('.kp-cl-eksik')).toHaveCount(2);
    await expect(list).toContainText('A cevap anahtarında 5 soru boş');
    await expect(list).toContainText('Ders dağılımı 20 sorunun 10 tanesini kapsıyor');
    await expect(list).toContainText('Salon yerleşimi yapılmadı');
    await expect(list).toContainText('Henüz okunan kâğıt yok');
    await expect(page.locator('#sg-tutanak')).toBeDisabled();
    // salonlar: 3 + 2
    await page.locator('#sl-halls').fill('Salon 1: 3\nSalon 2: 3');
    await page.locator('#sl-place').click();
    await expect(list).toContainText('5 öğrenci 2 salona yerleşti');
    await expect(page.locator('#sg-tutanak')).toBeEnabled();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#sg-tutanak').click()]);
    expect(dl.suggestedFilename()).toBe('salon-tutanaklari-gun-deneme.pdf');
    const b64 = (await import('fs')).readFileSync(await dl.path()).toString('base64');
    const pages = await page.evaluate(async (b64) => { const { getPdfLib } = await import('/assets/js/ba.js'); const L: any = await getPdfLib(); return (await L.PDFDocument.load(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))).getPageCount(); }, b64);
    expect(pages).toBe(3); // kontrol listesi + 2 salon
    // okumadan sonra: kayıtsız numara
    await page.evaluate(async () => {
      const DB = await import('/optik-okuma/kurum/db.js'); const ex = (await DB.all('sinav'))[0];
      await DB.putMany('sonuc', [{ sinavId: ex.id, no: '101', booklet: '', answers: 'A'.repeat(20), kontrol: 0, kaynak: 't', tarih: '' }, { sinavId: ex.id, no: '999', booklet: '', answers: 'B'.repeat(20), kontrol: 2, kaynak: 't', tarih: '' }]);
      window.dispatchEvent(new CustomEvent('kp-reload'));
    });
    await page.locator('#tab-salon').click();
    await expect(list).toContainText('2 kâğıt okundu');
    await expect(list).toContainText('1 kâğıtta kontrol bekleyen soru var');
    await expect(list).toContainText('1 sonuç öğrenci listesinde olmayan numaraya yazılmış');
    expect(external).toEqual([]);
  });
});
