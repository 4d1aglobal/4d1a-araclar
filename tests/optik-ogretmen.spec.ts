import { test, expect, Page } from '@playwright/test';
import { trackExternalRequests } from './helpers';
import { readFileSync } from 'fs';

const KEY = 'ABCDEABCDEABCDEABCDE'; // 20 soru: Türkçe 1-10, Matematik 11-20

async function setup(page: Page) {
  await page.goto('/optik-okuma/kurum/');
  await page.locator('#kg-hide').click();
  await page.locator('#st-file').setInputFiles({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('No;Ad Soyad;Sınıf\n101;Elif Kaya;12-A\n102;Mert Yıldız;12-A\n103;Ali Can;12-B\n104;Zeynep Ak;12-B\n') });
  await expect(page.locator('#st-rows tr')).toHaveCount(4);
}
async function exam(page: Page, ad: string, tarih: string, kazanim = '') {
  await page.locator('#tab-sinav').click();
  await page.locator('#ex-new').click();
  await page.locator('#ex-ad').fill(ad); await page.locator('#ex-tarih').fill(tarih);
  await page.locator('#ex-n').fill('20');
  await page.locator('#ex-sections').fill('Türkçe 1-10\nMatematik 11-20');
  await page.locator('#ex-keyA').fill(KEY);
  if (kazanim) { await page.locator('#ex-more-kazanim summary').click(); await page.locator('#ex-kazanim').fill(kazanim); }
  await page.locator('#ex-form button[type=submit]').click();
  await expect(page.locator('#kp-status')).toContainText('kaydedildi');
}
async function results(page: Page, ad: string, answers: Record<string, string>) {
  await page.evaluate(async ({ ad, answers }) => {
    const DB = await import('/optik-okuma/kurum/db.js');
    const ex = (await DB.all('sinav')).find((e: any) => e.ad === ad);
    await DB.putMany('sonuc', Object.entries(answers).map(([no, a]) => ({ sinavId: ex.id, no, booklet: '', answers: a, kontrol: [], kaynak: 't', tarih: new Date().toISOString() })));
    window.dispatchEvent(new CustomEvent('kp-reload'));
  }, { ad, answers });
}
const right = (k: number, rest = ' ') => KEY.slice(0, k) + rest.repeat(20 - k);

test.describe('Optik Okuma öğretmen raporu ve veli görüşmesi', () => {
  test('hesaplar: şube oranları, çeldirici, kazanım, veli sayfası (saf işlevler)', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const O = await import('/optik-okuma/kurum/ogretmen.js');
      const A = await import('/optik-okuma/kurum/analiz.js');
      const KEY = 'ABCDEABCDEABCDEABCDE';
      const ex = { ad: 'D', n: 20, choices: 5, keyA: KEY, penalty: 4, sections: [{ name: 'Türkçe', from: 1, to: 10 }, { name: 'Matematik', from: 11, to: 20 }], kazanim: Array(20).fill('').map((_, i) => (i >= 10 && i < 12 ? 'M.1' : '')) };
      const mk = (no: string, sinif: string, a: string) => { const x: any = { no, sinif, answers: a }; x.ev = A.evaluate(ex, x, null); return x; };
      // Q11 (anahtar A): 12-A ikisi doğru; 12-B ikisi C işaretlemiş
      const rows = [mk('1', '12-A', KEY), mk('2', '12-A', KEY.slice(0, 12) + '        '), mk('3', '12-B', KEY.slice(0, 10) + 'CB        '), mk('4', '12-B', KEY.slice(0, 10) + 'C         ')];
      const rep = O.teacherReport(ex, rows), m = rep[1], q11 = m.sorular[0];
      const ps = O.parentSheet('4', [{ exam: { ...ex, ad: 'D1' }, rows }, { exam: { ...ex, ad: 'D2' }, rows: rows.filter((x) => x.no !== '4') }]);
      return { ders: rep.map((d: any) => d.ad), subeler: m.subeler.map((x: any) => [x.sinif, x.n]), q11: [q11.key, q11.kurum, q11.sube['12-A'], q11.sube['12-B'], q11.celdirici, q11.celdiriciOran, O.flagQuestion(q11)], kaz: m.kazanimlar.map((k: any) => [k.kod, k.kurum, k.sube['12-B']]), ps: { kat: ps.sinavlar.map((x: any) => x.katilim), ders: ps.dersler.map((d: any) => d.ad), zayif: ps.zayifDers, kaz: ps.zayifKazanim.map((k: any) => [k.kod, k.dogru, k.toplam]) } };
    });
    expect(r.ders).toEqual(['Türkçe', 'Matematik']);
    expect(r.subeler).toEqual([['12-A', 2], ['12-B', 2]]);
    expect(r.q11).toEqual(['A', 0.5, 1, 0, 'C', 0.5, 'çeldirici C']);
    expect(r.kaz).toEqual([['M.1', 0.625, 0.25]]);
    expect(r.ps.kat).toEqual([true, false]);
    expect(r.ps.ders).toEqual(['Türkçe', 'Matematik']);
    expect(r.ps.zayif).toBe('Matematik');
    expect(r.ps.kaz).toEqual([['M.1', 0, 2]]);
  });

  test('Analiz sekmesinden öğretmen raporu ve veli görüşmesi PDF olarak iner', async ({ page }) => {
    const external = trackExternalRequests(page);
    await setup(page);
    await exam(page, 'Deneme 1', '2026-11-01');
    await exam(page, 'Deneme 2', '2026-12-01');
    await results(page, 'Deneme 1', { 101: right(18), 102: right(15), 103: right(12), 104: right(10) });
    await results(page, 'Deneme 2', { 101: right(16), 102: right(17), 103: right(11, 'C') });
    await page.locator('#tab-analiz').click();
    await page.locator('#an-exam').selectOption({ label: 'Deneme 2 · 01.12.2026' });
    await expect(page.locator('#an-rp-ders option')).toHaveCount(3);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#an-rp-teacher').click()]);
    expect(dl.suggestedFilename()).toBe('ogretmen-raporu-deneme-2.pdf');
    const pdf = readFileSync(await dl.path());
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    await expect(page.locator('#an-rp-info')).toContainText('2 ders için');
    const pages = await page.evaluate(async (b64) => {
      const { getPdfLib } = await import('/assets/js/ba.js'); const L: any = await getPdfLib();
      return (await L.PDFDocument.load(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))).getPageCount();
    }, pdf.toString('base64'));
    expect(pages).toBe(2);
    // tek ders
    await page.locator('#an-rp-ders').selectOption('Matematik');
    const [dl2] = await Promise.all([page.waitForEvent('download'), page.locator('#an-rp-teacher').click()]);
    expect(dl2.suggestedFilename()).toBe('ogretmen-raporu-deneme-2-matematik.pdf');
    // veli: öğrenci seçilmeden uyarı
    await page.locator('#an-rp-parent').click();
    await expect(page.locator('#an-rp-info')).toContainText('öğrenci seçin');
    await page.locator('#an-student').selectOption('102');
    const [dl3] = await Promise.all([page.waitForEvent('download'), page.locator('#an-rp-parent').click()]);
    expect(dl3.suggestedFilename()).toBe('veli-gorusmesi-mert-yildiz.pdf');
    // şube: 12-B'de iki öğrenci (Zeynep son sınava girmedi ama sayfası çıkar)
    await page.locator('#an-rp-sinif').selectOption('12-B');
    const [dl4] = await Promise.all([page.waitForEvent('download'), page.locator('#an-rp-parents').click()]);
    expect(dl4.suggestedFilename()).toBe('veli-gorusmesi-12-b.pdf');
    await expect(page.locator('#an-rp-info')).toContainText('2 öğrenci için');
    expect(external).toEqual([]);
  });
});
