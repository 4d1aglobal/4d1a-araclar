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

  test('OBP katkısı ve diploma notu okuma (saf işlevler)', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const Y = await import('/optik-okuma/kurum/yks.js'); const A = await import('/optik-okuma/kurum/analiz.js');
      const P = await fetch('/ayt-puan-hesapla/parametreler.json').then((x) => x.json());
      const st = A.studentsFromRows([['No', 'Ad Soyad', 'Sınıf', 'Diploma Notu', 'Önceki Yıl Yerleşti'], ['1', 'A', '12-A', '84,5', ''], ['2', 'B', '12-A', '120', 'Evet'], ['3', 'C', '12-A', '', 'hayır']]);
      return {
        o1: Y.obpOf({ diploma: 84.5 }, P), o2: Y.obpOf({ diploma: 40 }, P), o3: Y.obpOf({}, P), o4: Y.obpOf({ diploma: 90, yerlesmis: true }, P),
        pd: [A.parseDiploma('84,25'), A.parseDiploma(' 100 '), A.parseDiploma('abc'), A.parseDiploma(-1), A.parseDiploma(77)],
        list: st.list, errs: st.errors.length,
      };
    });
    expect(r.o1.obp).toBeCloseTo(422.5); expect(r.o1.katki).toBeCloseTo(50.7); expect(r.o1.varsayilan).toBe(false);
    expect(r.o2.obp).toBe(250); // 50 altı 50 sayılır
    expect(r.o3).toEqual({ obp: 250, katki: 30, varsayilan: true }); // bildirilmeyen 50 sayılır
    expect(r.o4.katki).toBeCloseTo(27); // önceki yıl yerleşen: 450 × 0,06
    expect(r.pd).toEqual([84.25, 100, null, null, 77]);
    expect(r.list).toEqual([{ no: '1', ad: 'A', sinif: '12-A', veliTel: '', diploma: 84.5 }, { no: '2', ad: 'B', sinif: '12-A', veliTel: '', yerlesmis: true }, { no: '3', ad: 'C', sinif: '12-A', veliTel: '', yerlesmis: false }]);
    expect(r.errs).toBe(1); // 120 geçersiz, öğrenci notsuz alındı
  });

  test('Sonuçlar sekmesinde TYT ve AYT denemeleri birleştirilir', async ({ page }) => {
    const external = trackExternalRequests(page);
    await page.goto('/optik-okuma/kurum/');
    await page.locator('#kg-hide').click();
    await page.locator('#st-file').setInputFiles({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('No;Ad Soyad;Sınıf;Diploma Notu;Önceki Yıl Yerleşti\n101;Elif Kaya;12-A;95;\n102;Mert Yıldız;12-A;;Evet\n') });
    await expect(page.locator('#st-rows')).toContainText('95');
    await expect(page.locator('#st-rows')).toContainText('Mert');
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
    // OBP: Elif 95 × 5 = 475 → +57 (437); Mert diploma yok (250) ve geçen yıl yerleşti → +15 (435)
    await box.locator('#yks-obp').check();
    await expect(rows.nth(0)).toContainText('Elif');
    await expect(rows.nth(0).locator('td').nth(5)).toHaveText('437,00');
    await expect(rows.nth(1).locator('td').nth(5)).toHaveText(/^435,0\d$/);
    await expect(rows.nth(1)).toContainText('diploma notu yok');
    await expect(page.locator('#yks-info')).toContainText('1 öğrencinin diploma notu yok');
    await box.locator('#yks-obp').uncheck();
    await box.locator('#yks-alan').selectOption('tyt');
    await expect(rows.nth(0)).toContainText('Elif');
    const [dl] = await Promise.all([page.waitForEvent('download'), box.locator('#yks-xlsx').click()]);
    expect(dl.suggestedFilename()).toBe('yks-birlesik-sonuc.xlsx');
    expect(external).toEqual([]);
  });
});
