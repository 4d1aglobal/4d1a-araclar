import { test, expect } from '@playwright/test';
import { trackExternalRequests } from './helpers';

test.describe('Optik Okuma YKS oturum birleştirme', () => {
  test('TYT ve AYT netlerinden alan puanları ve şartlar (saf işlevler)', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const Y = await import('/optik-okuma/kurum/yks.js');
      const P = await fetch('/ayt-puan-hesapla/parametreler.json').then((x) => x.json());
      const full = Y.yksScores({ turkce: 40, sosyal: 20, mat: 40, fen: 20 }, { mat: 40, fizik: 14, kimya: 13, biyoloji: 13 }, P);
      const half = Y.yksScores({ turkce: 20, sosyal: 10, mat: 20, fen: 10 }, { mat: 20, fizik: 7, kimya: 6.5, biyoloji: 6.5 }, P);
      const noTyt = Y.yksScores({ turkce: 0.25, mat: 0 }, { mat: 30 }, P);
      const rows = Y.combineSessions(
        [{ no: '1', ev: { ok: true, secs: [{ code: 'turkce', net: 30 }, { code: 'mat', net: 20 }] } }, { no: '2', ev: { ok: true, secs: [{ code: 'turkce', net: 35 }, { code: 'mat', net: 30 }] } }],
        [[{ no: '1', ev: { ok: true, secs: [{ code: 'mat', net: 25 }] } }], [{ no: '1', ev: { ok: true, secs: [{ code: 'mat', net: 30 }, { code: 'edebiyat', net: 10 }] } }, { no: '3', ev: { ok: true, secs: [{ code: 'mat', net: 40 }] } }]], P);
      return { full, half, noTyt, rows: rows.map((x: any) => [x.no, x.girdi.tyt, x.girdi.ayt, x.say != null, x.saySira ?? null, x.tytSira ?? null]) };
    });
    expect(Math.round(r.full.tyt)).toBe(500); expect(Math.round(r.full.say)).toBe(500);
    expect(r.full.ea).not.toBeNull(); // AYT Matematik EA'da da var
    expect(r.full.soz).toBeNull(); // sözel testlerinde net yok
    expect(Math.round(r.half.say)).toBe(300); // 100 + 200×0,4 + 120
    expect(r.noTyt).toEqual({ tyt: null, say: null, ea: null, soz: null });
    // 1: TYT + iki AYT oturumu (Matematikte yüksek net alınır); 2: yalnız TYT; 3: yalnız AYT
    expect(r.rows).toEqual([['1', true, true, true, 1, 2], ['2', true, false, false, null, 1], ['3', false, true, false, null, null]]);
  });

  test('Sonuçlar sekmesinde TYT ve AYT denemeleri birleştirilir', async ({ page }) => {
    const external = trackExternalRequests(page);
    await page.goto('/optik-okuma/kurum/');
    await page.locator('#kg-hide').click();
    await page.locator('#st-file').setInputFiles({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('No;Ad Soyad;Sınıf\n101;Elif Kaya;12-A\n102;Mert Yıldız;12-A\n') });
    for (const [tpl, ad] of [['tyt', 'TYT 5'], ['ayt-say', 'AYT 5']]) {
      await page.locator('#tab-sinav').click(); await page.locator('#ex-new').click();
      await page.locator('#ex-tpl').selectOption(tpl);
      await page.locator('#ex-ad').fill(ad); await page.locator('#ex-tarih').fill('2026-12-13');
      await page.locator('#ex-keyA').fill('A'.repeat(tpl === 'tyt' ? 120 : 80));
      await page.locator('#ex-form button[type=submit]').click();
      await expect(page.locator('#kp-status')).toContainText('kaydedildi');
    }
    await page.evaluate(async () => {
      const DB = await import('/optik-okuma/kurum/db.js'); const ex = await DB.all('sinav');
      const t = ex.find((e: any) => e.ad === 'TYT 5'), a = ex.find((e: any) => e.ad === 'AYT 5');
      await DB.putMany('sonuc', [
        { sinavId: t.id, no: '101', booklet: '', answers: 'A'.repeat(120), kontrol: 0 }, { sinavId: t.id, no: '102', booklet: '', answers: 'A'.repeat(60) + ' '.repeat(60), kontrol: 0 },
        { sinavId: a.id, no: '101', booklet: '', answers: 'A'.repeat(40) + ' '.repeat(40), kontrol: 0 }, { sinavId: a.id, no: '102', booklet: '', answers: 'A'.repeat(80), kontrol: 0 },
      ]);
      window.dispatchEvent(new CustomEvent('kp-reload'));
    });
    await page.locator('#tab-sonuc').click();
    const box = page.locator('#yks-box');
    await expect(box).toBeVisible();
    await box.locator('summary').click();
    await expect(box.locator('#yks-ayt input')).toBeChecked(); // aynı tarihli AYT kendiliğinden seçilir
    await box.locator('#yks-run').click();
    await expect(page.locator('#yks-info')).toContainText('2 öğrenci; 2 öğrenci iki oturuma da girdi');
    const rows = box.locator('#yks-rows tr');
    await expect(rows).toHaveCount(2);
    // Elif: TYT 500; SAY = 100 + 400×0,4 + Matematik 40×3 = 380. Mert: TYT 100+ (40×3,3+20×3,4)=300; SAY = 100+80+240 = 420
    await expect(rows.nth(0)).toContainText('Mert');
    await expect(rows.nth(0).locator('td').nth(5)).toHaveText(/^420,0\d$/);
    await expect(rows.nth(1).locator('td').nth(5)).toHaveText('380,00');
    await box.locator('#yks-alan').selectOption('tyt');
    await expect(rows.nth(0)).toContainText('Elif');
    const [dl] = await Promise.all([page.waitForEvent('download'), box.locator('#yks-xlsx').click()]);
    expect(dl.suggestedFilename()).toBe('yks-birlesik-sonuc.xlsx');
    expect(external).toEqual([]);
  });
});
