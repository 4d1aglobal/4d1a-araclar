import { test, expect } from '@playwright/test';
import { trackExternalRequests } from './helpers';

test.describe('Optik Okuma yıl devri', () => {
  test('şube adı yükseltme ve plan (saf işlevler)', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const Y = await import('/optik-okuma/kurum/yildevri.js');
      const st = [{ id: 1, sinif: '9-A' }, { id: 2, sinif: '11B' }, { id: 3, sinif: '12-C' }, { id: 4, sinif: 'TYT Grubu' }, { id: 5, sinif: '12-C' }, { id: 6, sinif: 'Mezun 2025', mezun: '2025' }];
      const plan = Y.rolloverPlan(st, 12);
      return {
        names: ['9-A', '11B', '12-C', '8/B', 'TYT Grubu', '13-A'].map((n) => Y.nextClass(n, 12)), lgs: Y.nextClass('8-A', 8),
        plan: plan.map((p: any) => [p.eski, p.n, p.yeni, p.mezun]),
        applied: Y.applyRollover(st, plan, '2026').map((s: any) => [s.id, s.sinif, s.mezun || null, s.eskiSinif]),
        warn: Y.planWarnings([{ eski: '10-A', yeni: '11-A' }, { eski: '10-B', yeni: '11-A' }, { eski: 'X', yeni: '' }]),
      };
    });
    expect(r.names.map((x: any) => x.yeni)).toEqual(['10-A', '12B', '', '9/B', 'TYT Grubu', '13-A']);
    expect(r.names[2].mezun).toBe(true);
    expect(r.lgs.mezun).toBe(true);
    expect(r.plan).toEqual([['9-A', 1, '10-A', false], ['11B', 1, '12B', false], ['TYT Grubu', 1, 'TYT Grubu', false], ['12-C', 2, '', true]]);
    expect(r.applied).toEqual([[1, '10-A', null, '9-A'], [2, '12B', null, '11B'], [3, 'Mezun 2026', '2026', '12-C'], [5, 'Mezun 2026', '2026', '12-C']]);
    expect(r.warn.length).toBe(2);
  });

  test('Kurum sekmesinde şubeler taşınır, geri alınır; eski sınavlar arşivlenip kaldırılır', async ({ page }) => {
    const external = trackExternalRequests(page);
    await page.goto('/optik-okuma/kurum/');
    await page.locator('#kg-hide').click();
    await page.locator('#st-file').setInputFiles({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('No;Ad Soyad;Sınıf\n101;Elif Kaya;11-A\n102;Mert Yıldız;12-A\n103;Ali Can;12-A\n') });
    await expect(page.locator('#st-rows tr')).toHaveCount(3);
    for (const [ad, t] of [['Eski Deneme', '2025-10-01'], ['Yeni Deneme', '2026-10-01']]) {
      await page.locator('#tab-sinav').click(); await page.locator('#ex-new').click();
      await page.locator('#ex-ad').fill(ad); await page.locator('#ex-tarih').fill(t);
      await page.locator('#ex-form button[type=submit]').click();
      await expect(page.locator('#kp-status')).toContainText('kaydedildi');
    }
    await page.locator('#tab-kurum').click();
    await page.locator('#yd-yil').fill('2026');
    await page.locator('#yd-preview').click();
    await expect(page.locator('#yd-plan tr')).toHaveCount(2);
    await expect(page.locator('#yd-plan-info')).toContainText('1 öğrenci yeni şubesine taşınacak, 2 öğrenci mezun');
    await page.locator('#yd-apply').click();
    await expect(page.locator('#yd-info')).toContainText('3 öğrencinin şubesi güncellendi');
    await page.locator('#tab-ogrenci').click();
    await expect(page.locator('#st-rows tr', { hasText: 'Elif' })).toContainText('12-A');
    await expect(page.locator('#st-rows tr', { hasText: 'Mert' })).toContainText('Mezun 2026');
    await page.locator('#tab-kurum').click();
    await page.locator('#yd-undo').click();
    await expect(page.locator('#yd-info')).toContainText('3 öğrenci eski şubesine döndü');
    await page.locator('#tab-ogrenci').click();
    await expect(page.locator('#st-rows tr', { hasText: 'Mert' })).toContainText('12-A');
    // arşiv
    await page.locator('#tab-kurum').click();
    await page.locator('#yd-gun').fill('2026-09-01');
    await expect(page.locator('#yd-remove')).toBeDisabled();
    await page.locator('#yd-archive').click(); // parola penceresi: boş bırakılır, şifresiz arşiv
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('dialog.kp-dialog button[type=submit]').click()]);
    expect(dl.suggestedFilename()).toBe('optik-arsiv-2026-09-01.json');
    const data = JSON.parse((await import('fs')).readFileSync(await dl.path(), 'utf8'));
    expect(data.tur).toBe('4d1a-optik-kurum-yedek');
    expect(data.arsiv.sinavlar.map((e: any) => e.ad)).toEqual(['Eski Deneme']);
    await page.locator('#yd-remove').click();
    await expect(page.locator('#yd-remove')).toContainText('Emin misiniz');
    await page.locator('#yd-remove').click();
    await expect(page.locator('#yd-info')).toContainText('1 sınav ve sonuçları panelden kaldırıldı');
    await page.locator('#tab-sinav').click();
    await expect(page.locator('#ex-rows tr')).toHaveCount(1);
    await expect(page.locator('#ex-rows')).toContainText('Yeni Deneme');
    expect(external).toEqual([]);
  });
});
