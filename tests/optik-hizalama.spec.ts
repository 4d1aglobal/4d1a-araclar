// Bütün okuyucuların paylaştığı karar (gradeRows) ve ince hizalama (alignMarks). Kâğıtlar yapaydır; gerçek kalem ve
// tarayıcı doğrulaması değildir.
import { test, expect } from '@playwright/test';

test.describe('Optik okuma: ortak karar ve ince hizalama (saf işlevler)', () => {
  test.beforeEach(async ({ page }) => { await page.goto('/optik-okuma/'); });

  test('gradeRows: soluk iz geniş ölçümde aranır, yeri kuşkulu ya da çemberi kayıp satır kontrole düşer', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const O: any = await import('/optik-okuma/logic.js');
      const n = 20, vals = Array.from({ length: n }, (_, q) => [0, 1, 2, 3, 4].map((k) => (q < 12 && k === q % 5 ? 0.6 : 0.01)));
      const genis = vals.map((v) => v.map((x) => x * 0.8 + 0.2)), kuskulu = vals.map((_, q) => q === 1 || q === 14);
      genis[15][3] = 0.32;  // ortayı ıskalayan işaret: yalnız kenarda iz var
      genis[2][0] = 0.02;   // çember yerinde yok
      const a = O.gradeRows(vals, 5, { genis, kuskulu }).answers;
      return { temiz: [a[0].st, a[0].pick], kuskulu: [a[1].st, a[1].why, O.why(a[1])], cember: [a[2].st, a[2].why], bos: a[13].st, kuskuluBos: a[14].st, kenar: [a[15].st, a[15].pick] };
    });
    expect(r.temiz).toEqual(['ok', 0]);
    expect(r.kuskulu).toEqual(['supheli', 'kayma', 'kâğıt burada kaymış, işaret yan şıkka ait olabilir']);
    expect(r.cember).toEqual(['supheli', 'kayma']);
    expect(r.bos).toBe('bos');
    expect(r.kuskuluBos).toBe('bos');
    expect(r.kenar).toEqual(['supheli', 3]);
  });

  test('alignMarks: kaymayı bulur, yarım aralığa yaklaşan kaymayı kuşkulu sayar', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const O: any = await import('/optik-okuma/logic.js');
      const rows = Array.from({ length: 20 }, (_, i) => [0, 1, 2, 3, 4].map((k) => [k * 10, i * 10]));
      const run = (dx: number, dy: number) => O.alignMarks((x: number, y: number) => { // her satırda bir dolu yuvarlak, yarıçap 3
        const i = Math.round((y - dy) / 10); return i >= 0 && i < 20 && Math.hypot(x - dx - (i % 5) * 10, y - dy - i * 10) <= 3 ? 0.8 : 0;
      }, rows, 10);
      const a = run(0, 0), b = run(2, -1.5), c = run(4.1, 0);
      return { a: Math.max(...a.map((o: any) => Math.hypot(o[0], o[1]))), b: b[10], bk: b.some((o: any) => o[2]), c: c.filter((o: any) => o[2]).length };
    });
    expect(r.a).toBeLessThan(0.3);
    expect(r.b[0]).toBeCloseTo(2, 0); expect(r.b[1]).toBeCloseTo(-1.5, 0);
    expect(r.bk).toBe(false);
    expect(r.c).toBeGreaterThan(15);
  });

  test('alignMarks: basılı çemberleri izler; bir şık yana ya da bir satır aşağı kaymış alan yerine oturur, çemberi eksik alan kuşkuludur', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const O: any = await import('/optik-okuma/logic.js');
      const rows = Array.from({ length: 20 }, (_, i) => [0, 1, 2, 3, 4].map((k) => [k * 10, i * 10]));
      // yalnız basılı çemberler, yarıçap 3; egri(i): kıvrık kâğıtta satırın yana kayması
      const run = (dx: number, dy: number, ink: number, sut = 5, egri = (_: number) => 0) => {
        const a = O.alignMarks((x: number, y: number) => {
          const i = Math.round((y - dy) / 10); if (i < 0 || i >= 20) return 0;
          const u = x - dx - egri(i), k = Math.round(u / 10);
          return k >= 0 && k < sut && Math.abs(Math.hypot(u - k * 10, y - dy - i * 10) - 3) < 0.6 ? ink : 0;
        }, rows, 10, 3);
        return { hata: Math.max(...a.map((o: any, i: number) => Math.hypot(o[0] - dx - egri(i), o[1] - dy))), kuskulu: a.filter((o: any) => o[2] === 2).length, iz: !!a.r };
      };
      const egri = (i: number) => 7 * Math.sin(i / 19 * Math.PI);
      const bos = Array.from({ length: 20 }, () => [0.01, 0.01, 0.01, 0.01, 0.01]);
      return {
        duz: run(0, 0, 0.6), yan: run(10, 0, 0.6), alt: run(0, 10, 0.6), soluk: run(10, 0, 0.05), kivrik: run(0, 0, 0.3, 5, egri), eksik: run(0, 0, 0.6, 4), yok: run(0, 0, 0),
        bos: O.gradeRows(bos, 5, { kuskulu: bos.map((_, i) => (i === 4 ? 2 : false)) }).answers.map((a: any) => a.st).filter((s: string) => s !== 'bos').length,
      };
    });
    for (const k of ['duz', 'yan', 'alt', 'soluk', 'kivrik'] as const) {
      expect(r[k].iz, k).toBe(true); expect(r[k].kuskulu, k).toBe(0); expect(r[k].hata, k).toBeLessThan(1.3);
    }
    expect(r.eksik.kuskulu).toBe(20);
    expect(r.yok).toEqual({ hata: 0, kuskulu: 0, iz: false });
    expect(r.bos).toBe(1);
  });

  test('edgeTraces: boş okunan numara sütununda yuvarlağın kenarında kalan iz bulunur', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const O: any = await import('/optik-okuma/logic.js');
      const w = Array.from({ length: 6 }, (_, c) => Array.from({ length: 10 }, (_, d) => 0.2 + ((c + d) % 3) * 0.005));
      const temiz = O.edgeTraces(w); w[4][7] = 0.4;
      return [temiz.some(Boolean), O.edgeTraces(w).map(Boolean)];
    });
    expect(r).toEqual([false, [false, false, false, false, true, false]]);
  });

  test('sureDigit: kâğıdın kaydığı yerde ne rakam ne boş sütun kesin sayılır', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const O: any = await import('/optik-okuma/logic.js'), iyi = Array(10).fill(false), kotu = iyi.map((_, d) => d === 3);
      return [O.sureDigit('3', iyi), O.sureDigit(' ', iyi), O.sureDigit('3', kotu), O.sureDigit('5', kotu), O.sureDigit(' ', kotu), O.sureDigit('?', iyi)];
    });
    expect(r).toEqual(['3', ' ', '?', '5', '?', '?']);
  });

  test('yayınevi formu: kıvrılmış, gölgeli kâğıt sessiz hata vermeden okunur', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const F: any = await import('/optik-okuma/form.js'), O: any = await import('/optik-okuma/logic.js'), K: any = await import('/optik-okuma/okuyucu.js'), T: any = await import('/optik-okuma/sablon-okuyucu.js');
      const s = 150 / 25.4, n = 40, W = Math.round(210 * s), H = Math.round(297 * s), P = (a: number[]) => [a[0] * s, a[1] * s], R = F.rng(5);
      const form = () => { const c = F.makeCanvas(W, H); F.drawForm(c.getContext('2d'), n, 5, 'D', s); return c; };
      const bos = form();
      const tpl = { id: 1, ad: 'x', tw: W, th: H, isaretler: [[12, 12], [198, 12], [198, 285], [12, 285]].map((m) => ({ x: m[0] * s, y: m[1] * s, a: (7 * s) ** 2 })), alanlar: [[0, 25], [25, 15]].map(([q, m]) => ({ tur: 'cevap', bas: q + 1, adet: m, sik: 5, p1: P(O.bubble(q, 0, n)), p2: P(O.bubble(q, 4, n)), p3: P(O.bubble(q + m - 1, 0, n)) })), imza: T.templateSignature(K.grayOf(bos), W, H) };
      const c = form(), x = c.getContext('2d'), truth: number[] = [];
      for (let q = 0; q < n; q++) { const k = q % 7 === 6 ? -1 : Math.floor(R() * 5); truth.push(k); if (k >= 0) { const b = O.bubble(q, k, n); x.fillStyle = 'rgba(50,52,58,.7)'; x.beginPath(); x.arc(b[0] * s, b[1] * s, 1.8 * s, 0, 7); x.fill(); } }
      // kıvrım: orta satırlar yana 1,3 mm kayar, köşeler yerinde kalır
      const o = F.makeCanvas(W, H), y = o.getContext('2d'); y.fillStyle = '#fff'; y.fillRect(0, 0, W, H);
      for (let i = 0; i < H; i++) y.drawImage(c, 0, i, W, 1, Math.sin(i / H * Math.PI) ** 2 * 1.3 * s, i, W, 1);
      const g = K.grayOf(o); for (let i = 0; i < g.length; i++) g[i] *= 1 - 0.3 * ((i % W) / W);
      const p = T.readWithTemplate(g, W, H, tpl); if (!p.ok) return { hata: p.error };
      return { sessiz: p.answers.filter((a: any, i: number) => a.st !== 'supheli' && a.pick !== truth[i]).length, dogru: p.answers.filter((a: any, i: number) => a.st !== 'supheli' && a.pick === truth[i]).length };
    }) as any;
    expect(r.hata).toBeUndefined();
    expect(r.sessiz).toBe(0);
    expect(r.dogru).toBeGreaterThanOrEqual(34);
  });
});
