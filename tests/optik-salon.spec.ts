import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { trackExternalRequests } from './helpers';

const KEY = 'ABCDEEDCBAABCDEEDCBA'; // 20 soru

test.describe('Optik Okuma salon ve dağıtım', () => {
  test('salon yerleşimi (salonlar ayrı, kitapçık dönüşümlü), listeler, salon formları ve girmeyen/kitapçık denetimi', async ({ page }) => {
    const external = trackExternalRequests(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/optik-okuma/kurum/');
    const csv = 'No;Ad Soyad;Sınıf\n101;Elif Kaya;12-A\n102;Mert Yıldız;12-A\n103;Ali Can;12-A\n201;Zeynep Arslan;12-B\n202;Deniz Ak;12-B\n203;Ece Gür;12-B\n';
    await page.locator('#st-file').setInputFiles({ name: 'liste.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await expect(page.locator('#st-rows tr')).toHaveCount(6);
    await page.locator('#tab-sinav').click();
    await page.locator('#ex-new').click();
    await page.locator('#ex-ad').fill('Salon Denemesi');
    await page.locator('#ex-n').fill('20');
    await page.locator('#ex-booklet').check();
    await page.locator('#ex-keyA').fill(KEY);
    await page.locator('#ex-keyB').fill(KEY.split('').reverse().join(''));
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('kaydedildi');

    await page.locator('#tab-salon').click();
    await expect(page.locator('#sl-exam')).toContainText('Salon Denemesi');
    await page.locator('#sl-halls').fill('Salon 1: 3\nKütüphane: 2');
    await expect(page.locator('#sl-halls-info')).toContainText('2 salon, 5 kişilik; yerleştirilecek öğrenci: 6. Kapasite 1 kişi eksik.');
    await page.locator('#sl-place').click();
    await expect(page.locator('#kp-status')).toContainText('5 öğrenci 2 salona yerleştirildi; kitapçıklar sıra numarasına göre dönüşümlü (A, B). 1 öğrenci yerleşmedi');
    await expect(page.locator('#sl-rows tr')).toHaveCount(2);
    await expect(page.locator('#sl-rows tr').first()).toContainText('A: 2, B: 1');
    const ex = await page.evaluate(async () => (await import('/optik-okuma/kurum/db.js')).all('sinav').then((a: any[]) => a[0]));
    const seats = Object.entries(ex.salon.atama as Record<string, [number, number, string]>).sort((a, b) => a[1][0] - b[1][0] || a[1][1] - b[1][1]);
    expect(seats.length).toBe(5); expect(ex.salon.kalan.length).toBe(1);
    // yan yana oturanlar farklı şubeden ve farklı kitapçıkla
    for (let i = 1; i < seats.length; i++) if (seats[i][1][0] === seats[i - 1][1][0]) {
      expect(seats[i][0][0]).not.toBe(seats[i - 1][0][0]);
      expect(seats[i][1][2]).not.toBe(seats[i - 1][1][2]);
    }
    // salon listeleri ve salon formları
    const [dx] = await Promise.all([page.waitForEvent('download'), page.locator('#sl-xlsx').click()]);
    expect(dx.suggestedFilename()).toBe('salon-listeleri-salon-denemesi.xlsx');
    const [df] = await Promise.all([page.waitForEvent('download'), page.locator('#sl-forms').click()]);
    expect(readFileSync((await df.path())!, 'latin1')).toMatch(/\/Count 5\b/);
    await expect(page.locator('#sl-info')).toContainText('Kâğıtlar okununca');

    // okuma: 1. salondaki ilk iki öğrenci; ikincisi atanmış kitapçığın tersini işaretler
    const [s1, s2] = [seats[0], seats[1]];
    const files = [];
    for (const [i, [no, a]] of [s1, s2].entries()) {
      const L = i === 0 ? a[2] : (a[2] === 'A' ? 'B' : 'A');
      const b64 = await page.evaluate(async (o) => {
        const F = await import('/optik-okuma/form.js');
        return F.sample(20, 5, o.key, o.seed, { booklet: o.L, no: o.no, name: 'Öğrenci' }).canvas.toDataURL('image/png').split(',')[1];
      }, { key: KEY, seed: 70 + i, L, no });
      files.push({ name: `s${i}.png`, mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') });
    }
    await page.locator('#tab-okuma').click();
    await page.locator('#rd-drop input[type=file]').setInputFiles(files);
    await expect(page.locator('#rd-rows tr')).toHaveCount(2, { timeout: 30_000 });
    await page.locator('#tab-salon').click();
    const row1 = page.locator('#sl-rows tr').first();
    await expect(row1.locator('td').nth(5)).toHaveText('2 / 3');
    await expect(row1.locator('td').nth(6)).toContainText('3.');
    await expect(row1.locator('td').nth(7)).toContainText(`2. `);
    await expect(row1.locator('td').nth(7)).toContainText(`(${s2[1][2]} yerine`);
    await expect(page.locator('#sl-rows tr').nth(1).locator('td').nth(5)).toHaveText('0 / 2');
    await expect(page.locator('#sl-info')).toContainText('2 kâğıt okundu: 3 öğrenci girmedi, 1 kâğıtta kitapçık atanandan farklı');
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('salon satırları ve yerleşim (saf işlevler)', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const S = await import('/optik-okuma/kurum/salon.js');
      const a = S.parseHalls('Salon 1: 30\nB Blok 102 24\n\nKütüphane;12\nbozuk satır\nsalon 1: 5');
      const st = Array.from({ length: 10 }, (_, i) => ({ no: String(100 + i), sinif: i < 7 ? 'A' : 'B' }));
      const p = S.place(st, [{ ad: 'X', kap: 6 }, { ad: 'Y', kap: 6 }], { mode: 'numara', books: 'ABCD' });
      return { halls: a.halls, errors: a.errors, p };
    });
    expect(r.halls).toEqual([{ ad: 'Salon 1', kap: 30 }, { ad: 'B Blok 102', kap: 24 }, { ad: 'Kütüphane', kap: 12 }]);
    expect(r.errors.length).toBe(2);
    expect(r.p.atama['100']).toEqual([0, 1, 'A']); expect(r.p.atama['103']).toEqual([0, 4, 'D']); expect(r.p.atama['106']).toEqual([1, 1, 'A']);
    expect(r.p.kalan).toEqual([]);
  });
});
