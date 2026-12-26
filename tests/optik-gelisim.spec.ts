import { test, expect, Page } from '@playwright/test';
import { trackExternalRequests } from './helpers';

const KEY = 'ABCDEABCDEABCDEABCDE'; // 20 soru: Türkçe 1-10, Matematik 11-20
/** Türkçe'den t, Matematik'ten m doğru; kalanı boş. */
const ans = (t: number, m: number) => KEY.slice(0, t).padEnd(10) + KEY.slice(10, 10 + m).padEnd(10);

async function seed(page: Page) {
  await page.goto('/optik-okuma/kurum/');
  await page.evaluate(async ({ KEY, papers }) => {
    const DB = await import('/optik-okuma/kurum/db.js');
    await DB.putMany('ogrenci', [['101', 'Elif Kaya', '12-A'], ['102', 'Mert Yıldız', '12-A'], ['103', 'Ali Can', '12-B'], ['104', 'Zeynep Ak', '12-B']].map(([no, ad, sinif]) => ({ no, ad, sinif, veliTel: '' })));
    for (const p of papers) {
      const sections = p.tek ? [{ name: 'Türkçe', from: 1, to: 20, code: '' }] : [{ name: 'Türkçe', from: 1, to: 10, code: '' }, { name: 'Matematik', from: 11, to: 20, code: '' }];
      const id = await DB.put('sinav', { sablon: p.sablon, ad: p.ad, tarih: p.tarih, n: 20, choices: 5, penalty: 4, scoreType: '', booklet: false, books: 2, keyA: KEY, keyB: '', keyC: '', keyD: '', sections, kazanim: [], iptal: {}, iptalKural: '' });
      await DB.putMany('sonuc', Object.entries(p.r).map(([no, answers]) => ({ sinavId: id, no, booklet: '', answers, kontrol: [], kaynak: 't', tarih: new Date().toISOString(), ...(no.startsWith('?') ? { eslesmedi: true } : {}) })));
    }
  }, {
    KEY, papers: [
      // bilerek tarih sırasının dışında kaydedilir
      { ad: 'Deneme 3', tarih: '2026-12-15', sablon: 'x', r: { 101: ans(10, 8), 102: ans(4, 4), 103: ans(9, 9), 104: ans(5, 5) } },
      { ad: 'Deneme 1', tarih: '2026-11-01', sablon: 'x', r: { 101: ans(6, 4), 102: ans(6, 6), 103: ans(5, 5), 104: ans(5, 5) } },
      { ad: 'Deneme 2', tarih: '2026-11-20', sablon: 'x', r: { 102: ans(5, 5), 103: ans(7, 7), '?1#1': ans(10, 10) } },
      { ad: 'Başka tür', tarih: '2026-12-01', sablon: 'y', tek: true, r: { 101: ans(1, 1), 102: ans(1, 1) } },
    ] as any[],
  });
  await page.reload();
  await page.locator('#tab-analiz').click();
  await page.locator('#an-exam').selectOption({ label: await page.locator('#an-exam option', { hasText: 'Deneme 3' }).innerText() });
}

test.describe('Optik Okuma gelişim grafikleri', () => {
  test('öğrencinin toplam ve ders netleri yalnız aynı tür sınavlarda çizilir, girmediği sınavda çizgi kesilir', async ({ page }) => {
    const external = trackExternalRequests(page), errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await seed(page);
    await page.locator('#an-student').selectOption('101');
    const box = page.locator('#an-progress'), main = box.locator('.gl-student > .gl-chart');
    await expect(box.locator('.gl-sum')).toHaveText('Son girdiği sınavda 18,00 net, şube ortalamasının 5,00 üstünde. İlk sınavından bu yana +8,00 net; aynı iki sınav arasında kurum ortalaması +3,00 net değişti.');
    await expect(main.locator('svg')).toHaveAttribute('aria-label', 'Toplam net gelişimi, Elif Kaya: Deneme 1 10,00, Deneme 2 girmedi, Deneme 3 18,00');
    await expect(main.locator('circle.is-ana')).toHaveCount(2);
    await expect(main.locator('polyline.is-ana')).toHaveCount(0); // iki noktanın arasında girilmeyen sınav var
    await expect(main.locator('polyline.is-sube')).toHaveCount(1);
    await expect(box).toContainText('öteki türler aşağıdaki tabloda');
    await expect(box.locator('.gl-card')).toHaveCount(2);
    await expect(box.locator('.gl-card').nth(1)).toContainText('8,00 / 10 net (+4,00)');
    // klavye: değerler ok tuşlarıyla da okunur
    await main.locator('svg').focus();
    await expect(main.locator('.gl-tip')).toContainText('Deneme 3');
    await page.keyboard.press('ArrowLeft');
    await expect(main.locator('.gl-tip')).toContainText('girmedi');
    await page.keyboard.press('Escape');
    await expect(main.locator('.gl-tip')).toBeHidden();
    await box.locator('.gl-more summary').click();
    await expect(box.locator('.gl-more tbody tr').first().locator('td')).toHaveText(['Türkçe (10 soru)', '6,00', '–', '10,00', '+4,00']);
    expect(external).toEqual([]); expect(errors).toEqual([]);
  });

  test('şubelerin ortalaması sınavdan sınava izlenir; ders ve şube seçilir, numarasız kâğıt sayılmaz', async ({ page }) => {
    await seed(page);
    const s = page.locator('#an-gelisim'), row = (i: number) => s.locator('tbody tr').nth(i).locator('td');
    await expect(row(0)).toHaveText(['12-A', '11,00', '10,00', '13,00', '+3,00', '2']);
    await expect(row(1)).toHaveText(['12-B', '10,00', '14,00', '14,00', '0,00', '2']);
    await expect(row(2)).toHaveText(['Kurum geneli', '10,50', '12,00', '13,50', '+1,50', '4']);
    await expect(s.locator('polyline.is-ana')).toHaveCount(1);
    await page.locator('#gl-ders').selectOption({ label: 'Matematik (10 soru)' });
    await expect(row(0)).toHaveText(['12-A', '5,00', '5,00', '6,00', '+1,00', '2']);
    await page.locator('#gl-sinif').selectOption('12-B');
    await expect(s.locator('svg')).toHaveAttribute('aria-label', /12-B: Deneme 1 5,00, Deneme 2 7,00, Deneme 3 7,00/);
    // başka türde tek sınav var: karşılaştırma yapılmaz
    await page.locator('#an-exam').selectOption({ label: await page.locator('#an-exam option', { hasText: 'Başka tür' }).innerText() });
    await expect(s).toContainText('en az iki sınav gerekir');
    await expect(s.locator('svg')).toHaveCount(0);
  });

  test('telefonda grafik sayfayı taşırmaz ve yazılar küçülmez', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await seed(page);
    await page.locator('#an-student').selectOption('101');
    const svg = page.locator('#an-progress .gl-student > .gl-chart svg');
    await expect.poll(async () => +(await svg.getAttribute('width'))!).toBeLessThan(340);
    expect(await svg.evaluate((e: SVGSVGElement) => e.getBoundingClientRect().width / e.viewBox.baseVal.width)).toBeCloseTo(1, 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
});
