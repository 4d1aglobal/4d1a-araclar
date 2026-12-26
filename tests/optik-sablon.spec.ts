import { test, expect } from '@playwright/test';

const PANEL = '/optik-okuma/kurum/';

test.describe('Hazır sınav şablonları', () => {
  test('ders aralıkları boşluksuz, sayılar resmî kılavuzlarla aynı', async ({ page }) => {
    await page.goto(PANEL);
    const T = await page.evaluate(async () => {
      const S = await import('/optik-okuma/kurum/sablon.js' as string), O = await import('/optik-okuma/logic.js' as string);
      return S.TEMPLATES.map((t: any) => ({ ...t, metin: S.sectionsText(t), hata: (O.parseSections || O.default.parseSections)(S.sectionsText(t), t.n).errors, grupVar: !t.grup || S.TEMPLATE_GROUPS.includes(t.grup) }));
    });
    expect(new Set(T.map((t: any) => t.id)).size).toBe(T.length);
    for (const t of T) {
      expect(t.hata, t.id).toEqual([]); expect(t.grupVar, t.id).toBe(true); expect(t.n, t.id).toBeLessThanOrEqual(120);
      let q = 1; for (const s of t.sections) { expect(s[1], `${t.id} ${s[0]}`).toBe(q); q = s[2] + 1; }
      if (t.sections.length) expect(q - 1, t.id).toBe(t.n);
      if (t.kaynak) expect(t.sure, t.id).toBeGreaterThan(0);
    }
    // [soru, şık, yanlış, süre, ders başına soru]: 2026 kılavuzları
    const beklenen: Record<string, any[]> = {
      lgs: [90, 4, 3, 155, [20, 10, 10, 10, 20, 20]], 'lgs-sozel': [50, 4, 3, 75, [20, 10, 10, 10]], 'lgs-sayisal': [40, 4, 3, 80, [20, 20]],
      'iokbs-5-7': [80, 4, 3, 100, [20, 20, 20, 20]], 'iokbs-8-11': [80, 4, 3, 100, [20, 20, 20, 20]],
      tyt: [120, 5, 4, 165, [40, 20, 40, 20]], 'tyt-ders': [120, 5, 4, 165, [40, 5, 5, 5, 5, 40, 7, 7, 6]], msu: [120, 5, 4, 165, [40, 20, 40, 20]],
      'ayt-say': [80, 5, 4, 180, [40, 14, 13, 13]], 'ayt-ea': [80, 5, 4, 180, [24, 10, 6, 40]], 'ayt-soz': [80, 5, 4, 180, [24, 10, 6, 11, 11, 12, 6]], 'ayt-dil': [80, 5, 4, 120, [80]],
      kpss: [120, 5, 4, 130, [30, 30, 27, 18, 9, 6]], 'kpss-alan': [40, 5, 4, 50, [40]], dhbt: [40, 5, 4, 60, [20, 20]], ekpss: [60, 5, 4, 60, [15, 15, 10, 6, 3, 5, 6]],
      ags: [80, 5, 4, 110, [15, 15, 6, 6, 30, 8]], oabt: [50, 5, 4, 70, [50]], ales: [100, 5, 4, 150, [50, 50]], dgs: [100, 5, 4, 135, [50, 50]], yds: [80, 5, 0, 180, [80]],
      mtsk: [50, 4, 0, 45, [12, 23, 9, 6]],
    };
    for (const t of T.filter((x: any) => x.kaynak)) expect([t.n, t.choices, t.penalty, t.sure, t.sections.map((s: any) => s[2] - s[1] + 1)], t.id).toEqual(beklenen[t.id]);
    expect(T.filter((x: any) => x.kaynak).length).toBe(Object.keys(beklenen).length);
  });

  test('şablon seçilince form dolar, süre ve kaynak görünür', async ({ page }) => {
    await page.goto(PANEL);
    await page.locator('#tab-sinav').click();
    await page.locator('#ex-new').click();
    await expect(page.locator('#ex-tpl-info')).toHaveText('');
    await page.locator('#ex-tpl').selectOption('ags');
    await expect(page.locator('#ex-n')).toHaveValue('80');
    await expect(page.locator('#ex-sections')).toHaveValue(/Mevzuat 73-80$/);
    await expect(page.locator('#ex-score')).toHaveValue('');
    await expect(page.locator('#ex-tpl-info')).toContainText('Süre 110 dk');
    await expect(page.locator('#ex-tpl-info')).toContainText('ÖSYM 2026-MEB-AGS kılavuzu');
    await page.locator('#ex-tpl').selectOption('lgs-sozel');
    await expect(page.locator('#ex-penalty')).toHaveValue('3');
    await expect(page.locator('#ex-choices')).toHaveValue('4');
    await expect(page.locator('#ex-tpl optgroup')).toHaveCount(6);
  });

  test('ders ders TYT, iptal olsa da dört testli TYT ile aynı puanı verir; elle yazılan ders adları eski kodunu korur', async ({ page }) => {
    await page.goto(PANEL);
    const r = await page.evaluate(async () => {
      const S = await import('/optik-okuma/kurum/sablon.js' as string), A = await import('/optik-okuma/kurum/analiz.js' as string);
      const P = await S.loadParams('tyt'), key = 'ABCDE'.repeat(24);
      const ans = key.split('').map((c, i) => (i % 7 === 0 ? 'ABCDE'[('ABCDE'.indexOf(c) + 1) % 5] : i % 11 === 0 ? ' ' : c)).join('');
      const run = (id: string, iptal: number[]) => { const t = S.tplById(id); return A.evaluate({ n: 120, choices: 5, penalty: 4, scoreType: 'tyt', keyA: key, iptal: { A: iptal }, iptalKural: 'olcekle', sections: t.sections.map((s: any) => ({ name: s[0], from: s[1], to: s[2], code: s[3] })) }, { answers: ans }, P); };
      const ilk = (ad: string) => S.TEMPLATES.flatMap((t: any) => t.sections).find((s: any) => s[3] && s[0] === ad)[3];
      return { a: run('tyt', []).puan, b: run('tyt-ders', []).puan, c: run('tyt', [42, 103]).puan, d: run('tyt-ders', [42, 103]).puan, kod: ['Tarih', 'Fizik', 'Kimya', 'Coğrafya', 'Din Kültürü'].map(ilk) };
    });
    expect(r.a).toBeGreaterThan(100);
    expect(r.b).toBeCloseTo(r.a, 6);
    expect(r.c).not.toBeCloseTo(r.a, 3);
    expect(r.d).toBeCloseTo(r.c, 6);
    expect(r.kod).toEqual(['tarih', 'fizik', 'kimya', 'cografya', 'din']);
  });
});
