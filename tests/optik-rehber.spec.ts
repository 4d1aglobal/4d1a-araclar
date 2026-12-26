import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { trackExternalRequests } from './helpers';

test.describe('Optik Okuma kurum paneli ilk kullanım', () => {
  test('başlangıç kutusu, örnek veriler, örnek taranmış kâğıtların okunması ve yalnızca örneklerin silinmesi', async ({ page }) => {
    const external = trackExternalRequests(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/optik-okuma/kurum/');
    const box = page.locator('#kp-guide');
    await expect(box).toBeVisible();
    await expect(box.locator('li.is-done')).toHaveCount(0);
    // kendi öğrencimiz: örnek silinince kalmalı
    await page.locator('#st-file').setInputFiles({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('No;Ad Soyad;Sınıf\n101;Kendi Öğrencim;9-A\n') });
    await expect(page.locator('#st-rows tr')).toHaveCount(1);
    await page.locator('#kg-load').click();
    await expect(page.locator('#kp-status')).toContainText('Örnek veriler yüklendi: 12 öğrenci, "Örnek Deneme" ve 12 sonuç');
    await expect(page.locator('#st-rows tr')).toHaveCount(13);
    // adımlar örneklerle değil, yalnızca kurumun kendi verisiyle tamamlanır
    await expect(box.locator('li.is-done')).toHaveCount(1);
    await expect(box.locator('li.is-next')).toContainText('Sınavı oluşturun');
    await expect(page.locator('#kg-clear')).toBeVisible();
    await expect(page.locator('#kg-load')).toBeHidden();
    await page.locator('#kg-results').click();
    await expect(page.locator('#rs-rows tr')).toHaveCount(12);
    await page.locator('#tab-analiz').click();
    await expect(page.locator('#an-out-rows tr')).toHaveCount(6);
    // örnek taranmış kâğıtlar okunur ve örnek öğrencilerle eşleşir
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#kg-scan').click()]);
    expect(dl.suggestedFilename()).toBe('ornek-taranmis-kagitlar.pdf');
    await page.locator('#tab-okuma').click();
    const v = await page.locator('#rd-exam option', { hasText: 'Örnek Deneme' }).first().getAttribute('value');
    await page.locator('#rd-exam').selectOption(v!);
    await page.locator('#rd-drop input[type=file]').setInputFiles({ name: 'ornek.pdf', mimeType: 'application/pdf', buffer: readFileSync((await dl.path())!) });
    await expect(page.locator('#rd-rows tr')).toHaveCount(4, { timeout: 40_000 });
    await expect(page.locator('#rd-rows tr').first()).toContainText('Ada Yılmaz');
    expect(await page.evaluate(() => localStorage.getItem('optik-deneme'))).toBeNull(); // örnek kâğıtlar deneme hakkından düşmez
    // hazır örnek sonuçların yerine geçer; ilk deneme "numara çakışması" uyarısıyla karşılaşmaz
    await expect(page.locator('#kp-status')).toContainText('4 sayfa okundu ve "Örnek Deneme" sınavına kaydedildi');
    // silme iki basış ister ve yalnızca örnekleri siler
    await page.locator('#kg-clear').click();
    await expect(page.locator('#kg-clear')).toContainText('Evet');
    await page.locator('#kg-clear').click();
    await expect(page.locator('#kp-status')).toContainText('Örnek veriler silindi (12 öğrenci, 1 sınav)');
    await page.locator('#tab-ogrenci').click();
    await expect(page.locator('#st-rows tr')).toHaveCount(1);
    expect(await page.evaluate(async () => (await (await import('/optik-okuma/kurum/db.js')).all('sonuc')).length)).toBe(0);
    // gizle / yeniden göster
    await page.locator('#kg-hide').click();
    await expect(box).toBeHidden();
    await page.reload();
    await expect(box).toBeHidden();
    await page.locator('#tab-kurum').click();
    await page.locator('#ku-guide').click();
    await expect(box).toBeVisible();
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('örnek kâğıtlar indirmeden tek düğmeyle okunur, kendi adımlarını tamamlamış saymaz', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    await page.locator('#kg-load').click();
    await expect(page.locator('#kg-read')).toBeVisible();
    await page.locator('#kg-read').click();
    await expect(page.locator('#tab-okuma')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#rd-rows tr')).toHaveCount(4, { timeout: 40_000 });
    await expect(page.locator('#rd-rows tr').first()).toContainText('Ada Yılmaz');
    // hazır örnek sonuçların yerine geçer; ilk deneme "numara çakışması" uyarısıyla karşılaşmaz
    await expect(page.locator('#kp-status')).toContainText('4 sayfa okundu ve "Örnek Deneme" sınavına kaydedildi');
    await page.locator('#tab-sonuc').click();
    await expect(page.locator('#kp-guide li.is-done')).toHaveCount(0);
  });
});
