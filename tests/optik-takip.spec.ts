import { test, expect, Page } from '@playwright/test';
import { trackExternalRequests } from './helpers';

const KEY = 'ABCDEABCDEABCDEABCDE'; // 20 soru

async function setup(page: Page) {
  await page.goto('/optik-okuma/kurum/');
  await page.locator('#kg-hide').click();
  await page.locator('#st-file').setInputFiles({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('No;Ad Soyad;Sınıf\n101;Elif Kaya;12-A\n102;Mert Yıldız;12-A\n103;Ali Can;12-B\n') });
  await expect(page.locator('#st-rows tr')).toHaveCount(3);
}
async function exam(page: Page, ad: string, tarih: string) {
  await page.locator('#tab-sinav').click();
  await page.locator('#ex-new').click();
  await page.locator('#ex-ad').fill(ad); await page.locator('#ex-tarih').fill(tarih);
  await page.locator('#ex-n').fill('20');
  await page.locator('#ex-sections').fill('Türkçe 1-10\nMatematik 11-20');
  await page.locator('#ex-keyA').fill(KEY);
  await page.locator('#ex-form button[type=submit]').click();
  await expect(page.locator('#kp-status')).toContainText('kaydedildi');
}
/** Sonuçları doğrudan depoya yazar: answers[no] = cevap dizgisi. */
async function results(page: Page, ad: string, answers: Record<string, string>) {
  await page.evaluate(async ({ ad, answers }) => {
    const DB = await import('/optik-okuma/kurum/db.js');
    const ex = (await DB.all('sinav')).find((e: any) => e.ad === ad);
    await DB.putMany('sonuc', Object.entries(answers).map(([no, a]) => ({ sinavId: ex.id, no, booklet: '', answers: a, kontrol: [], kaynak: 't', tarih: new Date().toISOString() })));
    window.dispatchEvent(new CustomEvent('kp-reload'));
  }, { ad, answers });
}
const right = (k: number) => KEY.slice(0, k) + ' '.repeat(20 - k);

test.describe('Optik Okuma takip: anahtar değişikliği, erken uyarı, kâğıt sayımı', () => {
  test('anahtar düzeltilince neti ve sırası değişen öğrenciler listelenir, eski anahtar saklanır', async ({ page }) => {
    const external = trackExternalRequests(page);
    await setup(page);
    await exam(page, 'Deneme 1', '2026-12-01');
    // 101: ilk 12 doğru; 102: ilk 10 doğru + 11-14 'E'
    await results(page, 'Deneme 1', { 101: right(12), 102: KEY.slice(0, 10) + 'EEEE' + '      ' });
    await page.locator('#tab-sonuc').click();
    await expect(page.locator('#rs-rows tr')).toHaveCount(2);
    await expect(page.locator('#rs-keychange')).toBeHidden();
    // yayınevi 11-14. soruların anahtarını "E" olarak düzeltti
    await page.locator('#tab-sinav').click();
    await page.locator('#ex-rows button', { hasText: 'Düzenle' }).first().click();
    await page.locator('#ex-keyA').fill(KEY.slice(0, 10) + 'EEEE' + KEY.slice(14));
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('2 kâğıttan 2 öğrencinin neti ya da sırası değişti');
    await page.locator('#tab-sonuc').click();
    const box = page.locator('#rs-keychange');
    await expect(box).toBeVisible();
    await box.locator('summary').click();
    await expect(box.locator('tbody tr')).toHaveCount(2);
    const mert = box.locator('tbody tr', { hasText: 'Mert' });
    await expect(mert.locator('td').nth(2)).toHaveText('9,00'); // 10 D, 4 Y
    await expect(mert.locator('td').nth(3)).toHaveText('14,00');
    await expect(mert.locator('td').nth(4)).toHaveText('2'); await expect(mert.locator('td').nth(5)).toHaveText('1');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#rs-kc-xlsx').click()]);
    expect(dl.suggestedFilename()).toBe('anahtar-degisikligi-deneme-1.xlsx');
    const ex = await page.evaluate(async () => (await import('/optik-okuma/kurum/db.js')).all('sinav').then((a: any[]) => a[0]));
    expect(ex.anahtarGecmis.length).toBe(1); expect(ex.anahtarGecmis[0].keyA).toBe(KEY);
    // adı değişince yeni kayıt açılmaz
    await page.locator('#tab-sinav').click();
    await page.locator('#ex-rows button', { hasText: 'Düzenle' }).first().click();
    await page.locator('#ex-ad').fill('Deneme 1 (düzeltilmiş)');
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).not.toContainText('Puanlama değişti');
    expect(external).toEqual([]);
  });

  test('rehberlik listesi: art arda düşüş, son sınava girmeme, eşik altı ders', async ({ page }) => {
    await setup(page);
    for (const [i, d] of ['2026-11-01', '2026-11-15', '2026-12-01'].entries()) await exam(page, `D${i + 1}`, d);
    await results(page, 'D1', { 101: right(18), 102: right(15), 103: right(16) });
    await results(page, 'D2', { 101: right(15), 102: right(16), 103: right(16) });
    // D3'e 12-B hiç girmedi (Ali Can uyarılmaz); 12-A'dan Mert girmedi
    await results(page, 'D3', { 101: right(12) }); // Matematik 2/10
    await page.locator('#tab-analiz').click();
    const rows = page.locator('#an-warn-rows tr');
    await expect(rows).toHaveCount(2);
    const elif = rows.filter({ hasText: 'Elif' });
    await expect(elif).toContainText('3 sınavdır neti düşüyor (18,0 → 15,0 → 12,0)');
    await expect(elif).toContainText('%30 başarının altında: Matematik');
    await expect(rows.filter({ hasText: 'Mert' })).toContainText('son sınava (D3) girmedi');
    await expect(rows.filter({ hasText: 'Ali Can' })).toHaveCount(0);
    await page.locator('#an-warn-esik').selectOption('0.2');
    await expect(elif).not.toContainText('başarının altında');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#an-warn-xlsx').click()]);
    expect(dl.suggestedFilename()).toBe('rehberlik-erken-uyari.xlsx');
  });

  test('salon kâğıt sayımı: teslim edilen ile okunan tutmazsa uyarır', async ({ page }) => {
    await setup(page);
    await exam(page, 'Sayım', '2026-12-05');
    await page.locator('#tab-salon').click();
    await page.locator('#sl-halls').fill('Salon 1: 3');
    await page.locator('#sl-place').click();
    await expect(page.locator('#sl-rows tr')).toHaveCount(1);
    await results(page, 'Sayım', { 101: right(10), 102: right(12) });
    await page.locator('#tab-salon').click();
    const inp = page.locator('#sl-rows input[type=number]');
    await inp.fill('3'); await inp.press('Tab');
    await expect(page.locator('#sl-rows tr').first()).toContainText('1 kâğıt okunmadı');
    await expect(page.locator('#sl-info')).toContainText('Kâğıt sayısı tutmayan salon: Salon 1 (teslim 3, okunan 2)');
    await page.locator('#sl-rows input[type=number]').fill('2'); await page.locator('#sl-rows input[type=number]').press('Tab');
    await expect(page.locator('#sl-info')).toContainText('Teslim edilen kâğıt sayıları okunanlarla tutuyor');
    // sayfa yenilense de kalır
    await page.reload(); await page.locator('#tab-salon').click();
    await expect(page.locator('#sl-rows input[type=number]')).toHaveValue('2');
  });
});
