import { test, expect, Page } from '@playwright/test';
import { readFileSync } from 'fs';

const KEY = 'ABCDEABCDEABCDEABCDE';

/** Üç şube, bir deneme (12'ler girmemiş) ve bir anket kaydeder. */
async function seed(page: Page) {
  await page.goto('/optik-okuma/kurum/');
  await page.evaluate(async (KEY) => {
    const DB = await import('/optik-okuma/kurum/db.js');
    await DB.put('ayar', { id: 'kurum', ad: 'Kurs' });
    await DB.putMany('ogrenci', [['101', 'Elif Kaya', '8-A'], ['102', 'Mert Yıldız', '8-A'], ['103', 'Ali Can', '8-B'], ['201', 'Zeynep Ak', '12-SAY A']].map(([no, ad, sinif]) => ({ no, ad, sinif })));
    const s = await DB.put('sinav', { ad: 'Deneme', tarih: '2026-12-01', n: 20, choices: 5, penalty: 4, scoreType: '', sections: [{ name: 'Türkçe', from: 1, to: 10 }, { name: 'Matematik', from: 11, to: 20 }], keyA: KEY });
    const a = await DB.put('sinav', { ad: 'Veli anketi', tarih: '2026-12-02', n: 5, choices: 5, penalty: 0, scoreType: '', sections: [], keyA: '', anket: true, olcek: 'memnuniyet', anketSorular: ['Bir', 'İki', 'Üç', 'Dört', 'Beş'] });
    const kayit = (sinavId: number, no: string, answers: string) => ({ sinavId, no, booklet: '', answers, kontrol: [], tarih: new Date().toISOString() });
    await DB.putMany('sonuc', [kayit(s, '101', KEY), kayit(s, '103', 'B' + KEY.slice(1)), kayit(a, 'K0001', 'AABBA')]);
  }, KEY);
  await page.reload();
}
const pick = async (page: Page, sel: string, ad: string) => {
  const v = await page.locator(sel).evaluate((s: HTMLSelectElement, ad) => [...s.options].find((o) => o.text.startsWith(ad))!.value, ad);
  await page.locator(sel).selectOption(v);
};

test.describe('Optik Okuma sonuç ekranları ve çıktılar', () => {
  test('soru aralıkları, puan adı, karne cevap satırları ve sınıf düzeyi (saf işlevler)', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const O = await import('/optik-okuma/kurum/ogretmen.js'), K = await import('/optik-okuma/kurum/karne.js'), A = await import('/optik-okuma/kurum/analiz.js');
      const st = [['1', '8-A'], ['2', '12-SAY A'], ['3', '8-B'], ['4', '']].map(([no, sinif]) => ({ no, sinif }));
      const d = { c: ['', 'A'.repeat(50)], d: [['Türkçe'], ['Fizik']], b: [[1, 45], [46, 48]] };
      return {
        ranges: [O.ranges([10, 8, 9, 14]), O.ranges([3, 4]), O.ranges([])],
        puan: [K.scoreLabel('LGS puanı (yaklaşık)'), K.scoreLabel('TYT puanı (yaklaşık; OBP hariç)').not, K.scoreLabel('').ad],
        satir: K.answerRows(d, 40).map((x: any) => [x.ad, x.from, x.to]), eski: K.answerRows({ c: d.c, d: d.d }, 40).map((x: any) => [x.ad, x.from, x.to]),
        duzey: ['8-A', '12 SAY A', 'Mezun 2026', ''].map(A.gradeOf),
        disi: [...A.otherLevels(st, [{ sinif: '8-A' }])], secili: [...A.otherLevels(st, [{ sinif: '8-A' }], '12-SAY A')], bilinmiyor: [...A.otherLevels(st, [{ sinif: '' }])],
      };
    });
    expect(r.ranges).toEqual(['8–10, 14', '3, 4', '']);
    expect(r.puan).toEqual([{ ad: 'LGS puanı', not: 'Puan tahminidir, resmî puan değildir.' }, 'Puan tahminidir, resmî puan değildir (OBP hariç).', 'Puan']);
    expect(r.satir).toEqual([['Türkçe', 1, 40], ['', 41, 45], ['Fizik', 46, 48], ['', 49, 50]]); // derse girmeyen sorular da görünür
    expect(r.eski).toEqual([['', 1, 40], ['', 41, 50]]); // ders aralığı taşımayan eski veli bağlantıları açılmaya devam eder
    expect(r.duzey).toEqual(['8', '12', '', '']);
    expect([r.disi, r.secili, r.bilinmiyor]).toEqual([['12'], [], []]);
  });

  test('girmeyenlerde sınava hiç katılmayan düzey sayılmaz; üst üste çizimde satır yinelenmez', async ({ page }) => {
    await seed(page);
    await page.locator('#tab-sonuc').click(); await pick(page, '#rs-exam', 'Deneme');
    await expect(page.locator('#rs-rows tr')).toHaveCount(2);
    await expect(page.locator('#p-sonuc')).toContainText('102 · Mert Yıldız');
    await expect(page.locator('#p-sonuc')).not.toContainText('201 · Zeynep Ak');
    await expect(page.locator('#rs-absent-note')).toContainText('12. sınıf');
    await page.evaluate(() => { const s = document.querySelector('#rs-exam')!; for (let i = 0; i < 3; i++) s.dispatchEvent(new Event('change')); (document.querySelector('#tab-sonuc') as HTMLElement).click(); });
    await page.waitForTimeout(500);
    await expect(page.locator('#rs-rows tr')).toHaveCount(2);
  });

  test('CSV ondalıkları virgüllüdür; Excel sütun genişliği ve süzgeçle iner', async ({ page }) => {
    await seed(page);
    await page.locator('#tab-sonuc').click(); await pick(page, '#rs-exam', 'Deneme');
    await expect(page.locator('#rs-rows tr')).toHaveCount(2);
    const [csv] = await Promise.all([page.waitForEvent('download'), page.locator('#rs-csv').click()]);
    const t = readFileSync((await csv.path())!, 'utf8');
    expect(t).toContain('18,75'); expect(t).not.toContain('18.75');
    const [xl] = await Promise.all([page.waitForEvent('download'), page.locator('#rs-xlsx').click()]);
    const b64 = readFileSync((await xl.path())!).toString('base64');
    const ws = await page.evaluate((b) => { const X = (window as any).XLSX, wb = X.read(b, { type: 'base64', cellStyles: true }), s = wb.Sheets[wb.SheetNames[0]]; return { cols: (s['!cols'] || []).length, filtre: !!s['!autofilter'] }; }, b64);
    expect(ws.cols).toBeGreaterThan(5); expect(ws.filtre).toBe(true);
  });

  test('anket seçilince net, soru ve kazanım analizi gizlenir; tablo bölgeleri ayrı ad taşır', async ({ page }) => {
    await seed(page);
    await page.locator('#tab-analiz').click(); await pick(page, '#an-exam', 'Veli anketi');
    await expect(page.locator('#an-anket-rows tr')).toHaveCount(5);
    await expect(page.locator('#an-b-sube')).toBeHidden(); await expect(page.locator('#an-b-ortak')).toBeHidden();
    await pick(page, '#an-exam', 'Deneme');
    await expect(page.locator('#an-b-sube')).toBeVisible(); await expect(page.locator('#an-anket')).toBeHidden();
    const adlar = await page.locator('#p-analiz .kp-tablewrap').evaluateAll((l) => l.map((x) => x.getAttribute('aria-label')));
    expect(new Set(adlar).size).toBe(adlar.length);
  });

  test('yoklama formunda uzun adlar kesilmez ve yuvarlağa değmez', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const Y = await import('/optik-okuma/kurum/yoklama.js');
      const ad = 'Yağmur Kılıçdaroğlu Şahinbaşoğlu', p = Y.yoklamaPrims({ nos: ['1010'], sinif: '8-A' }, new Map([['1010', ad]]), 0, null).find((x: any) => String(x.s).startsWith('Yağmur'));
      return { s: p.s, sag: p.x + p.max, sol: Y.rowBubble(0, 0)[0] - 2 };
    });
    expect(r.s).toBe('Yağmur Kılıçdaroğlu Şahinbaşoğlu  (1010)');
    expect(r.sag).toBeLessThan(r.sol);
  });

  test('rapor PDF yazıcısı uzun metni kenar boşluğunda keser, üst satırda iki ad çakışmaz', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const { pdfWriter } = await import('/optik-okuma/kurum/pdfyaz.js');
      const w: any = await pdfWriter('deneme'); w.page();
      const cizim: any[] = [], asil = w.pg.drawText.bind(w.pg); w.pg.drawText = (t: string, o: any) => { cizim.push({ t, x: o.x, son: o.x + w.width(t, o.size), size: o.size }); asil(t, o); };
      const uzun = 'Çok uzun kurum ve sınav adı '.repeat(12);
      w.text(uzun, w.M, 500, { size: 12, min: 9 }); w.band(uzun, uzun); w.band('Kurs', 'Deneme 1');
      return { cizim, sag: w.W - w.M };
    });
    const [duz, sol, sag, k, d] = r.cizim;
    expect(duz.size).toBe(9); expect(duz.t.endsWith('…')).toBe(true); expect(duz.son).toBeLessThanOrEqual(r.sag + 0.5);
    expect(sol.son).toBeLessThan(sag.x); expect(sag.son).toBeLessThanOrEqual(r.sag + 0.5);
    expect([k.t, d.t]).toEqual(['Kurs', 'Deneme 1']);
  });

  test('sınav yokken analizde boş başlık kalmaz', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    await page.locator('#tab-analiz').click();
    await expect(page.locator('#an-b-sube')).toBeHidden(); await expect(page.locator('#an-b-ogrenci')).toBeVisible();
    await expect(page.locator('#an-student')).toContainText('sınav gerekir');
  });

  test('360 pikselde öğrenci adı tabloda sabit kalır, sayfa yana taşmaz', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await seed(page);
    await page.locator('#tab-sonuc').click(); await pick(page, '#rs-exam', 'Deneme');
    const ad = page.locator('#rs-rows tr').first().locator('.kp-ad');
    const x = await ad.evaluate((td) => { // dar ekranda kaydıran öğe tablonun kendisi ya da kutusudur
      const t = td.closest('table')!; for (const e of [t, t.parentElement!]) e.scrollLeft = 9999;
      return td.getBoundingClientRect().left - t.parentElement!.getBoundingClientRect().left;
    });
    expect(Math.abs(x)).toBeLessThan(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    // gelişim grafiği küçültülmez: çizim genişliği kutununkiyle aynıdır
    await page.locator('#tab-analiz').click(); await pick(page, '#an-exam', 'Deneme'); await page.locator('#an-student').selectOption('101');
    const g = await page.locator('#an-progress .gl-chart svg').first().evaluate((s: SVGSVGElement) => [s.viewBox.baseVal.width, s.getBoundingClientRect().width]);
    expect(Math.abs(g[0] - g[1])).toBeLessThan(3);
  });
});
