import { test, expect } from '@playwright/test';
import { trackExternalRequests } from './helpers';

const KEY = 'ABCDEABCDE';
const KAZANIM = ['Üslü', 'Üslü', 'Kökler', 'Kökler', 'Kümeler', 'Kümeler', 'Oran', 'Oran', 'Hız', 'Hız'];

test.describe('Optik Okuma kişiye özel çalışma listesi', () => {
  test('öncelik, toparlanan konu, kitapçık numarası, iptal ve kazanımsız sınav (saf işlev)', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async ({ KEY, KAZANIM }) => {
      const C = await import('/optik-okuma/kurum/calisma.js'), A = await import('/optik-okuma/kurum/analiz.js'), K = await import('/optik-okuma/kurum/kitapcik.js');
      const base: any = { n: 10, choices: 5, keyA: KEY, penalty: 4, sections: [{ name: 'Mat', from: 1, to: 10 }], kazanim: KAZANIM };
      const prep = (ex: any, list: any[]) => C.prepareExam(ex, list.map(([no, answers, booklet = '']) => { const x: any = { no, answers, booklet }; x.ev = A.evaluate(ex, x, null); return x; }));
      const sinif = (bad: string) => ['2', '3', '4', '5', '6', '7'].map((no) => [no, bad]);
      // eski deneme: Üslü iki yanlış, Kökler iki boş. Yeni: Üslü iki doğru; Kökler yine boş; Hız iki yanlış ama kurumda da yapan yok
      const eski = prep({ ...base, id: 1, ad: 'D1' }, [['1', 'BA  EABCDE'], ...sinif(KEY)]);
      const yeni = prep({ ...base, id: 2, ad: 'D2' }, [['1', 'AB  EABCAA'], ...sinif('ABCDEABC  ')]);
      const p = C.studyPlan('1', [eski, yeni]);
      // tek denemede tek yanlış; iptal edilen soru listeye girmez
      const ip = C.studyPlan('1', [prep({ ...base, ad: 'D3', iptal: { A: [3] } }, [['1', 'AB AEABCDE']])]);
      // B kitapçığı ters sırada: A'daki 1. soru B'de 10. soru
      const sira: any = { B: { q: [9, 8, 7, 6, 5, 4, 3, 2, 1, 0], c: Array(10).fill([0, 1, 2, 3, 4]) } };
      const kit: any = { ...base, ad: 'D4', booklet: true, books: 2, sira, keyB: K.keyFor(sira.B, KEY) };
      const b = C.studyPlan('1', [prep(kit, [['1', kit.keyB.slice(0, 9) + 'C', 'B']])]);
      // sırası bilinmeyen kitapçık ve kazanımsız sınav: ders altında
      const bz = C.studyPlan('1', [prep({ ...kit, sira: null }, [['1', kit.keyB.slice(0, 9) + 'C', 'B']])]);
      const kz = C.studyPlan('1', [prep({ ...base, kazanim: [] }, [['1', 'ABCDEABC  ']])]);
      // aynı adlı konu iki derste ayrı kalır
      const iki = C.studyPlan('1', [prep({ ...base, sections: [{ name: 'Fizik', from: 1, to: 5 }, { name: 'Kimya', from: 6, to: 10 }], kazanim: Array(10).fill('Grafik') }, [['1', 'BBCDEABCDA']])]);
      const kisa = (x: any) => x.konular.map((k: any) => [k.konu, k.kayip, k.toplam, k.oncelik]);
      return { p, kisa: kisa(p), ip, b: b.konular[0], bz, kz, iki: iki.konular.map((k: any) => [k.ders, k.toplam]), yok: C.studyPlan('99', [eski, yeni]) };
    }, { KEY, KAZANIM });
    expect(r.kisa).toEqual([['Kökler', 4, 4, 'önce'], ['Hız', 2, 4, 'önce']]);
    expect(r.p.duzelen).toEqual([{ ders: 'Mat', konu: 'Üslü' }]);
    expect(r.p.konular[0].neden).toBe('4 soruda 4 kayıp (4 boş); 2 denemede; kurumun çoğu doğru yaptı');
    expect(r.p.konular[0].sorular.map((s: any) => [s.deneme, s.no])).toEqual([['D1', [3, 4]], ['D2', [3, 4]]]);
    // Kökler: 4 boş, her biri 1 net × (6+1)/(6+2); ağırlıklar kısalır
    expect(r.p.konular[0].puan).toBeCloseTo(2 * 7 / 8, 6);
    // Hız: iki yanlış, 1,25 net × (0+1)/(6+2); eski denemede hepsi doğru
    expect(r.p.konular[1].puan).toBeCloseTo((2 * 1.25 / 8) / 1.75, 6);
    expect(r.ip.konular.map((k: any) => [k.konu, k.toplam, k.kayip])).toEqual([['Kökler', 1, 1]]);
    expect(r.ip.konular[0].neden).toContain('tek soruya dayanıyor');
    expect([r.b.konu, r.b.sorular[0].no]).toEqual(['Üslü', [10]]);
    expect(r.bz.konular).toEqual([]);
    expect(r.bz.konusuz[0]).toMatchObject({ ders: 'Mat', kayip: 1 });
    expect(r.kz.konusuz[0]).toMatchObject({ ders: 'Mat', kayip: 2 });
    expect(r.iki).toEqual(expect.arrayContaining([['Fizik', 5], ['Kimya', 5]]));
    expect(r.yok.konular).toEqual([]);
  });

  test('ekranda liste görünür, PDF iner, kontrol bekleyen kâğıtta önce uyarır; ağa istek çıkmaz', async ({ page }) => {
    const external = trackExternalRequests(page);
    await page.goto('/optik-okuma/kurum/');
    await page.evaluate(async ({ KEY, KAZANIM }) => {
      const DB = await import('/optik-okuma/kurum/db.js');
      await DB.putMany('ogrenci', [{ no: '101', ad: 'Elif Kaya', sinif: '12-A', veliTel: '' }, { no: '102', ad: 'Mert Yıldız', sinif: '12-A', veliTel: '' }, { no: '103', ad: 'Ali Can', sinif: '12-B', veliTel: '' }]);
      const ex = (ad: string, tarih: string, kazanim: string[]) => ({ ad, tarih, n: 10, choices: 5, penalty: 4, keyA: KEY, sections: [{ name: 'Matematik', from: 1, to: 10 }], kazanim });
      await DB.putMany('sinav', [ex('Birinci', '2026-11-01', KAZANIM), ex('İkinci', '2026-12-01', KAZANIM), ex('Kazanımsız', '2026-12-10', [])]);
      const id = Object.fromEntries((await DB.all('sinav')).map((x: any) => [x.ad, x.id]));
      const s = (ad: string, no: string, answers: string, kontrol = 0) => ({ sinavId: id[ad], no, booklet: '', answers, kontrol, kaynak: 't', tarih: '' });
      await DB.putMany('sonuc', [s('Birinci', '101', 'AB  EABCDE'), s('İkinci', '101', 'AB  EABCDE'), s('İkinci', '102', KEY), s('İkinci', '103', 'EBCDEABCDE', 1), s('Kazanımsız', '101', 'ABCDEABC  ')]);
      window.dispatchEvent(new CustomEvent('kp-reload'));
    }, { KEY, KAZANIM });
    await page.locator('#tab-sonuc').click();
    await page.locator('#rs-exam').selectOption({ label: await page.locator('#rs-exam option', { hasText: 'İkinci' }).innerText() });
    await page.locator('#cl-box > summary').click();
    await expect(page.locator('#cl-ogrenci option')).toHaveCount(3);
    await page.locator('#cl-ogrenci').selectOption('101');
    await page.locator('#cl-goster').click();
    await expect(page.locator('#cl-rows tr')).toHaveCount(1);
    await expect(page.locator('#cl-rows')).toContainText('Birinci: 3, 4 · İkinci: 3, 4');
    await page.locator('#cl-kapsam').selectOption('1');
    await expect(page.locator('#cl-tablo')).toBeHidden(); // seçim değişince eski liste kalmaz
    await page.locator('#cl-goster').click();
    await expect(page.locator('#cl-rows')).toContainText('2 soruda 2 kayıp (2 boş)');
    const [bir] = await Promise.all([page.waitForEvent('download'), page.locator('#cl-pdf').click()]);
    expect(bir.suggestedFilename()).toBe('calisma-listesi-ikinci-elif-kaya.pdf');
    await page.locator('#cl-pdf-hepsi').click();
    await expect(page.locator('#kp-error')).toContainText('1 kâğıt kontrol bekliyor');
    const [hepsi] = await Promise.all([page.waitForEvent('download'), page.locator('#cl-pdf-hepsi').click()]);
    expect(hepsi.suggestedFilename()).toBe('calisma-listesi-ikinci.pdf');
    await expect(page.locator('#cl-info')).toContainText('3 öğrenci için');
    // kazanımı olmayan sınavda ders ders gösterir ve ne yapılacağını söyler
    await page.locator('#rs-exam').selectOption({ label: await page.locator('#rs-exam option', { hasText: 'Kazanımsız' }).innerText() });
    await expect(page.locator('#cl-ogrenci option')).toHaveCount(1);
    await page.locator('#cl-goster').click();
    await expect(page.locator('#cl-rows')).toContainText('9, 10');
    await expect(page.locator('#cl-info')).toContainText('kazanım girilmemiş');
    expect(external).toEqual([]);
  });
});
