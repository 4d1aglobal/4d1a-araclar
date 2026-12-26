import { test, expect } from '@playwright/test';
import { trackExternalRequests } from './helpers';

const KEY = 'ABCDEABCDE';

test.describe('Optik Okuma yazılı sınav puanlama', () => {
  test('soru tanımı, puan hücresi, birleşik puan ve Excel satırları (saf işlevler)', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const Y = await import('/optik-okuma/kurum/yazili.js');
      const p = Y.parseOpen('1. soru: 10\nProblem 15\n\nbozuk satır');
      const ex: any = { n: 10, yazili: p.list };
      return {
        list: p.list, errors: p.errors, tm: Y.testMaxOf(ex), tm2: Y.testMaxOf({ ...ex, testMax: 50 }),
        cells: [Y.cellPoint('7,5', 10), Y.cellPoint('', 10), Y.cellPoint('11', 10).err, Y.cellPoint('x', 10).err],
        comb: Y.combined(ex, { ok: true, net: 8 }, [10, null]), neg: Y.combined(ex, { ok: true, net: -1 }, [5, 5]).test,
        rows: Y.pointsFromRows([['No', 'Ad', '1. soru', 'Problem'], ['101', 'Elif', '8', '12,5'], ['102', 'Mert', '', '20'], ['', '', '', '']], ex),
      };
    });
    expect(r.list).toEqual([{ ad: '1. soru', max: 10 }, { ad: 'Problem', max: 15 }]);
    expect(r.errors.length).toBe(1);
    expect(r.tm).toBe(75); expect(r.tm2).toBe(50);
    expect(r.cells[0]).toEqual({ v: 7.5 }); expect(r.cells[1]).toEqual({ v: null });
    expect(r.cells[2]).toContain('0–10'); expect(r.cells[3]).toContain('sayı değil');
    expect(r.comb).toEqual({ test: 60, yazili: 10, toplam: 70, eksik: 1 });
    expect(r.neg).toBe(0);
    expect(r.rows.count).toBe(2);
    expect(r.rows.puan).toEqual({ 101: [8, 12.5], 102: [null, null] });
    expect(r.rows.errors.join(' ')).toContain('15 aralığında değil');
  });

  test('sınavda yazılı sorular tanımlanır, puan girilir, Excel sonucuna toplam eklenir', async ({ page }) => {
    const external = trackExternalRequests(page);
    await page.goto('/optik-okuma/kurum/');
    await page.locator('#kg-hide').click();
    await page.locator('#st-file').setInputFiles({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('No;Ad Soyad;Sınıf\n101;Elif Kaya;12-A\n102;Mert Yıldız;12-A\n') });
    await page.locator('#tab-sinav').click(); await page.locator('#ex-new').click();
    await page.locator('#ex-ad').fill('Karma Yazılı'); await page.locator('#ex-n').fill('10'); await page.locator('#ex-penalty').selectOption('0');
    await page.locator('#ex-keyA').fill(KEY);
    await page.locator('#ex-more-yazili summary').click();
    await page.locator('#ex-yazili').fill('1. soru: 20\n2. soru: 30');
    await expect(page.locator('#ex-yazili-info')).toContainText('2 açık uçlu soru, toplam 50 puan; test bölümü 50 puan, sınav 100 puan');
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('kaydedildi');
    await page.evaluate(async () => {
      const DB = await import('/optik-okuma/kurum/db.js'); const ex = (await DB.all('sinav'))[0];
      await DB.putMany('sonuc', [['101', 'ABCDEABCDE'], ['102', 'ABCDE     ']].map(([no, answers]) => ({ sinavId: ex.id, no, booklet: '', answers, kontrol: 0, kaynak: 't', tarih: '' })));
      window.dispatchEvent(new CustomEvent('kp-reload'));
    });
    await page.locator('#tab-sonuc').click();
    const box = page.locator('#yz-box');
    await expect(box).toBeVisible();
    await expect(box.locator('tbody tr')).toHaveCount(2);
    const elif = box.locator('tbody tr', { hasText: 'Elif' });
    await elif.locator('input').first().fill('15'); await elif.locator('input').first().press('Enter');
    // Enter alttaki öğrenciye geçer
    await expect(box.locator('tbody tr', { hasText: 'Mert' }).locator('input').first()).toBeFocused();
    await elif.locator('input').nth(1).fill('22,5'); await elif.locator('input').nth(1).press('Tab');
    await expect(elif.locator('td').last()).toHaveText('87,5'); // 50 + 15 + 22,5
    const mert = box.locator('tbody tr', { hasText: 'Mert' });
    await mert.locator('input').nth(1).fill('35'); await mert.locator('input').nth(1).press('Tab');
    await expect(page.locator('#yz-info')).toContainText('0–30 aralığında değil');
    await mert.locator('input').nth(1).fill('10'); await mert.locator('input').nth(1).press('Tab');
    await expect(mert.locator('td').last()).toHaveText('35 (eksik 1)'); // 25 + 10, 1. soru boş
    await expect(page.locator('#yz-info')).toContainText('1 / 2 öğrencinin');
    // sınav formu açıkken yeniden kaydedilse de puanlar korunur
    await page.locator('#tab-sinav').click();
    await page.locator('#ex-rows button', { hasText: 'Düzenle' }).first().click();
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('kaydedildi');
    await page.locator('#tab-sonuc').click();
    await expect(elif.locator('td').last()).toHaveText('87,5');
    // Excel sonuç dosyasında yazılı sütunları
    const aoa = await page.evaluate(async () => {
      const DB = await import('/optik-okuma/kurum/db.js'); const ex = (await DB.all('sinav'))[0];
      return ex.yaziliPuan;
    });
    expect(aoa).toEqual({ 101: [15, 22.5], 102: [null, 10] });
    // 102'nin bir yazılı puanı girilmedi: ilk basış uyarır
    await page.locator('#rs-csv').click();
    await expect(page.locator('#kp-error')).toContainText('1 öğrencinin yazılı puanı eksik');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#rs-csv').click()]);
    const csv = (await import('fs')).readFileSync(await dl.path(), 'utf8');
    expect(csv).toContain('1. soru (20)');
    expect(csv).toContain('Toplam puan');
    expect(csv).toMatch(/87[.,]5/);
    expect(csv).toContain('yazılı puanı eksik');
    expect(external).toEqual([]);
  });
});

test('karne ve veli bağlantısında yazılı puan ve toplam görünür', async ({ page }) => {
  await page.goto('/optik-okuma/kurum/');
  const link = await page.evaluate(async () => {
    const K = await import('/optik-okuma/kurum/karne.js');
    const d: any = { v: 1, k: 'Kurum', s: { a: 'Karma', t: '', p: '' }, o: { a: 'Elif Kaya', n: '101', c: '12-A' }, t: { D: 10, Y: 0, B: 0, n: 10, p: null, sk: 1, kN: 2, ss: 1, sN: 2, so: 7.5, ko: 7.5 }, d: [], g: [], z: [], c: ['ABCDEABCDE', 'ABCDEABCDE'], y: [37.5, 87.5, 100] };
    return K.parentLink(d);
  });
  await page.goto(link);
  await expect(page.locator('body')).toContainText('Yazılı puan');
  await expect(page.locator('body')).toContainText('Toplam (100,00 üzerinden)');
  await expect(page.locator('body')).toContainText('87,50');
});
