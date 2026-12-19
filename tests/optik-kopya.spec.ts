import { test, expect } from '@playwright/test';
import { trackExternalRequests } from './helpers';

// Yapay sınav: 40 soru, 30 öğrenci; 7 ile 18 aynı yanlışları paylaşıyor (biri diğerinden almış gibi).
function makeData() {
  let s = 12345; const R = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const L = 'ABCDE', key = Array.from({ length: 40 }, (_, i) => L[(i * 7 + 3) % 5]).join('');
  const sheets: Record<string, string> = {};
  for (let st = 1; st <= 30; st++) {
    const a0 = 0.35 + R() * 0.5, ability = st === 7 ? 0.3 : a0;
    sheets[String(100 + st)] = Array.from(key, (k) => { const r = R(); if (r < ability) return k; if (r < ability + 0.12) return ' '; let w; do { w = L[Math.floor(R() * 5)]; } while (w === k); return w; }).join('');
  }
  // 118, 107'nin kâğıdını büyük ölçüde kopyalıyor (yanlışları dahil), birkaç soruyu kendisi değiştiriyor
  const src = sheets['107'];
  sheets['118'] = Array.from(src, (c, i) => (i % 9 === 4 ? key[i] : c)).join('');
  return { key, sheets };
}

test.describe('Optik Okuma ortak yanlış incelemesi', () => {
  test('kopyalanmış kâğıt çifti bulunur, bağımsız kâğıtlar listelenmez (saf işlev)', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const { key, sheets } = makeData();
    const r = await page.evaluate(async ({ key, sheets }) => {
      const K = await import('/optik-okuma/kurum/kopya.js');
      const A = await import('/optik-okuma/kurum/analiz.js');
      const ex = { n: 40, choices: 5, keyA: key, penalty: 4, sections: [] };
      const rows = Object.entries(sheets).map(([no, answers]) => { const x: any = { no, answers }; x.ev = A.evaluate(ex, x, null); return x; });
      const res = K.commonWrong(ex, rows, {});
      const plan = { salonlar: [{ ad: 'S1' }, { ad: 'S2' }], atama: { 107: [0, 3, 'A'], 118: [0, 4, 'B'] } };
      const res2 = K.commonWrong(ex, rows, { plan, sameHall: true });
      const plan2 = { salonlar: [{ ad: 'S1' }, { ad: 'S2' }], atama: { 107: [0, 3, 'A'], 118: [1, 4, 'B'] } };
      const res3 = K.commonWrong(ex, rows, { plan: plan2, sameHall: true });
      return { n: res.n, pairs: res.pairs.map((p: any) => [p.a, p.b, p.seviye]), top: res.pairs[0], near: res2.pairs.map((p: any) => [p.a, p.b, p.ayniSalon, p.mesafe]), other: res3.pairs.length };
    }, { key, sheets });
    expect(r.n).toBe(30);
    expect(r.pairs).toEqual([['107', '118', 'yüksek']]);
    expect(r.top.ortak).toBeGreaterThan(r.top.beklenen * 3);
    expect(r.near).toEqual([['107', '118', true, 1]]);
    expect(r.other).toBe(0);
  });

  test('Analiz sekmesinde çiftler listelenir ve Excel iner', async ({ page }) => {
    const external = trackExternalRequests(page);
    const { key, sheets } = makeData();
    await page.goto('/optik-okuma/kurum/');
    await page.locator('#kg-hide').click();
    await page.locator('#st-file').setInputFiles({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('No;Ad Soyad;Sınıf\n' + Object.keys(sheets).map((no) => `${no};Öğrenci ${no};12-A`).join('\n') + '\n') });
    await page.locator('#tab-sinav').click(); await page.locator('#ex-new').click();
    await page.locator('#ex-ad').fill('Kopya Deneme'); await page.locator('#ex-n').fill('40'); await page.locator('#ex-keyA').fill(key);
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('kaydedildi');
    await page.evaluate(async (sheets) => {
      const DB = await import('/optik-okuma/kurum/db.js'); const ex = (await DB.all('sinav'))[0];
      await DB.putMany('sonuc', Object.entries(sheets).map(([no, answers]) => ({ sinavId: ex.id, no, booklet: '', answers, kontrol: [], kaynak: 't', tarih: '' })));
      window.dispatchEvent(new CustomEvent('kp-reload'));
    }, sheets);
    await page.locator('#tab-analiz').click();
    await page.locator('#an-cw-run').click();
    await expect(page.locator('#an-cw-info')).toContainText('30 kâğıt, 40 soru karşılaştırıldı: 1 çift');
    const row = page.locator('#an-cw-rows tr');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('Öğrenci 107 (107)');
    await expect(row).toContainText('Öğrenci 118 (118)');
    await expect(row.locator('td').nth(6)).toHaveText('yüksek');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#an-cw-xlsx').click()]);
    expect(dl.suggestedFilename()).toBe('ortak-yanlis-kopya-deneme.xlsx');
    // eşik yükselince liste boşalır
    await page.locator('#an-cw-min').selectOption('10');
    await page.locator('#an-cw-run').click();
    await expect(page.locator('#an-cw-info')).toContainText(/çift yok|1 çift/);
    expect(external).toEqual([]);
  });
});
