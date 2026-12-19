import { test, expect } from '@playwright/test';
import { trackExternalRequests } from './helpers';

const KEY = 'ABCDEABCDE';

test.describe('Optik Okuma yanlış defteri', () => {
  test('kendi kitapçığındaki numara, A sırasındaki kazanım ve öncelik (saf işlev)', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async (KEY) => {
      const D = await import('/optik-okuma/kurum/defter.js');
      const A = await import('/optik-okuma/kurum/analiz.js');
      const K = await import('/optik-okuma/kurum/kitapcik.js');
      // B kitapçığı: sorular ters sırada, şıklar aynı
      const sira = { B: { q: [9, 8, 7, 6, 5, 4, 3, 2, 1, 0], c: Array(10).fill([0, 1, 2, 3, 4]) } };
      const ex: any = { n: 10, choices: 5, booklet: true, books: 2, keyA: KEY, penalty: 4, sira, sections: [{ name: 'Mat', from: 1, to: 10 }], kazanim: ['K1', 'K1', 'K2', 'K2', 'K3', 'K3', 'K4', 'K4', 'K5', 'K5'] };
      ex.keyB = K.keyFor(sira.B, KEY);
      const mk = (no: string, booklet: string, answers: string) => { const x: any = { no, booklet, answers }; x.ev = A.evaluate(ex, x, null); return x; };
      // A kâğıtları: hepsi 1. soruyu (K1) doğru yapıyor
      const rows = [mk('1', 'A', KEY), mk('2', 'A', KEY), mk('3', 'A', KEY.slice(0, 5) + '     '), mk('9', 'B', ex.keyB.slice(0, 9) + 'C')];
      const rates = D.correctRates(ex, rows);
      const d = D.wrongBook(ex, rows[3], rates);
      const d3 = D.wrongBook(ex, rows[2], rates);
      return { keyB: ex.keyB, items: d.items.map((x: any) => [x.no, x.kazanim, x.cevap, x.dogru, x.oncelik]), d3: d3.items.map((x: any) => [x.no, x.durum, x.kazanim]), str: d3.strateji, out: D.byOutcome(d3.items).map((o: any) => [o.kazanim, o.sorular]) };
    }, KEY);
    expect(r.keyB).toBe('EDCBAEDCBA');
    // B'deki 10. soru = A'daki 1. soru (K1), herkes doğru yapmış → öncelik
    expect(r.items).toEqual([[10, 'K1', 'C', 'A', 'önce']]);
    expect(r.d3.map((x: any) => x[0])).toEqual([6, 7, 8, 9, 10]);
    expect(r.d3[0]).toEqual([6, 'boş', 'K3']);
    expect(r.out).toEqual([['K4', [7, 8]], ['K5', [9, 10]], ['K3', [6]]]);
  });

  test('Sonuçlar sekmesinden şube için yanlış defteri iner; kontrol bekleyen kâğıtta önce uyarır', async ({ page }) => {
    const external = trackExternalRequests(page);
    await page.goto('/optik-okuma/kurum/');
    await page.locator('#kg-hide').click();
    await page.locator('#st-file').setInputFiles({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('No;Ad Soyad;Sınıf\n101;Elif Kaya;12-A\n102;Mert Yıldız;12-A\n103;Ali Can;12-B\n') });
    await page.locator('#tab-sinav').click(); await page.locator('#ex-new').click();
    await page.locator('#ex-ad').fill('Defter Deneme'); await page.locator('#ex-n').fill('10'); await page.locator('#ex-keyA').fill(KEY);
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('kaydedildi');
    await page.evaluate(async () => {
      const DB = await import('/optik-okuma/kurum/db.js'); const ex = (await DB.all('sinav'))[0];
      await DB.putMany('sonuc', [['101', 'ABCDEABCDE', 0], ['102', 'ABCDEAB   ', 0], ['103', 'EBCDEABCDE', 1]].map(([no, answers, kontrol]) => ({ sinavId: ex.id, no, booklet: '', answers, kontrol, kaynak: 't', tarih: '' })));
      window.dispatchEvent(new CustomEvent('kp-reload'));
    });
    await page.locator('#tab-sonuc').click();
    await page.locator('#rs-defter').click();
    await expect(page.locator('#kp-error')).toContainText('1 kâğıt kontrol bekliyor');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#rs-defter').click()]);
    expect(dl.suggestedFilename()).toBe('yanlis-defteri-defter-deneme.pdf');
    await expect(page.locator('#rs-info')).toContainText('3 öğrenci için');
    await page.locator('#rs-sinif').selectOption('12-A');
    const [dl2] = await Promise.all([page.waitForEvent('download'), page.locator('#rs-defter').click()]);
    expect(dl2.suggestedFilename()).toBe('yanlis-defteri-defter-deneme-12-a.pdf');
    await expect(page.locator('#rs-info')).toContainText('2 öğrenci için');
    expect(external).toEqual([]);
  });
});
