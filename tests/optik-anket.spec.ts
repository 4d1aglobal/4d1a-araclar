import { test, expect, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { trackExternalRequests } from './helpers';

async function sheet(page: Page, o: any) {
  const b64 = await page.evaluate(async (opts) => {
    const F = await import('/optik-okuma/form.js');
    return F.sample(opts.n, 5, opts.key, opts.seed, opts).canvas.toDataURL('image/png').split(',')[1];
  }, o);
  return Buffer.from(b64, 'base64');
}

test.describe('Optik Okuma anket', () => {
  test('dağılım, ortalama, olumlu oranı ve anonim numara (saf işlevler)', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const A = await import('/optik-okuma/kurum/anket.js');
      const ex = { n: 5, choices: 5, anketSorular: A.parseQuestions('1. Dersler anlaşılır\n2) Ödevler yeterli\n\nEtüt saatleri uygun\nRehberlik yararlı\nTesisler temiz') };
      const st = A.surveyStats(ex, [{ answers: 'AABE*' }, { answers: 'ABBE ' }, { answers: 'BCBDA' }, { answers: 'A    ' }]);
      return { q: ex.anketSorular, s0: st.sorular[0], s3: [st.sorular[3].ort, st.sorular[3].olumlu], s4: [st.sorular[4].bos, st.sorular[4].gecersiz, st.sorular[4].yanit], all: A.overall(st), no: [A.nextAnonNo([]), A.nextAnonNo([{ no: 'K0007' }, { no: '101' }])] };
    });
    expect(r.q).toEqual(['Dersler anlaşılır', 'Ödevler yeterli', 'Etüt saatleri uygun', 'Rehberlik yararlı', 'Tesisler temiz']);
    expect(r.s0.say).toEqual([3, 1, 0, 0, 0]); expect(r.s0.ort).toBe(4.75); expect(r.s0.olumlu).toBe(1);
    expect(r.s3).toEqual([4 / 3, 0]);
    expect(r.s4).toEqual([2, 1, 1]);
    expect(r.no).toEqual(['K0001', 'K0008']);
    expect(r.all).toBeGreaterThan(2);
  });

  test('anket oluşturulur, formlar anonim okunur, Analiz sekmesinde sonuç ve PDF/Excel', async ({ page }) => {
    const external = trackExternalRequests(page);
    await page.goto('/optik-okuma/kurum/');
    await page.locator('#kg-hide').click();
    await page.locator('#tab-sinav').click(); await page.locator('#ex-new').click();
    await page.locator('#ex-ad').fill('Memnuniyet Anketi');
    await page.locator('#ex-more-anket summary').click();
    await page.locator('#ex-anket').check();
    await page.locator('#ex-olcek').selectOption('memnuniyet');
    await page.locator('#ex-anket-sorular').fill('Dersler anlaşılır\nÖdevler yeterli\nEtüt saatleri uygun\nRehberlik yararlı\nTesisler temiz\nDeneme sınavları faydalı');
    await expect(page.locator('#ex-anket-info')).toContainText('6 soru');
    await expect(page.locator('#ex-n')).toHaveValue('6');
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('kaydedildi');
    // üç form okut (yapay tarama)
    await page.locator('#tab-okuma').click();
    const files = [];
    for (const [i, key] of ['AAABBA', 'ABACBA', 'AABEAA'].entries()) files.push({ name: `a${i}.png`, mimeType: 'image/png', buffer: await sheet(page, { n: 6, key, seed: 70 + i, wrong: 0, blank: 0 }) });
    await page.locator('#rd-drop input[type=file]').setInputFiles(files);
    await expect(page.locator('#rd-rows tr')).toHaveCount(3, { timeout: 30_000 });
    await expect(page.locator('#rd-rows tr').nth(0)).toContainText('anonim · K0001');
    await expect(page.locator('#rd-rows tr').nth(2)).toContainText('anonim · K0003');
    await expect(page.locator('#rd-summary')).toContainText('0 kâğıt öğrenciyle eşleşmedi');
    await page.locator('#tab-analiz').click();
    const box = page.locator('#an-anket');
    await expect(box).toBeVisible();
    await expect(page.locator('#an-anket-info')).toContainText('3 form okundu');
    await expect(page.locator('#an-anket-head')).toContainText('A: Çok memnunum');
    await expect(page.locator('#an-anket-rows tr')).toHaveCount(6);
    const [d1] = await Promise.all([page.waitForEvent('download'), page.locator('#an-anket-sheet').click()]);
    expect(d1.suggestedFilename()).toBe('anket-sorulari-memnuniyet-anketi.pdf');
    const [d2] = await Promise.all([page.waitForEvent('download'), page.locator('#an-anket-pdf').click()]);
    expect(readFileSync((await d2.path())!, 'latin1').slice(0, 5)).toBe('%PDF-');
    const [d3] = await Promise.all([page.waitForEvent('download'), page.locator('#an-anket-xlsx').click()]);
    expect(d3.suggestedFilename()).toBe('anket-sonuclari-memnuniyet-anketi.xlsx');
    // sonuçlar sekmesinde "kayıtsız numara" uyarısı çıkmaz
    await page.locator('#tab-sonuc').click();
    await expect(page.locator('#rs-warn')).toBeHidden();
    expect(external).toEqual([]);
  });
});
