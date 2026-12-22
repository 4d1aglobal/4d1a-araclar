// Ortak yanlış incelemesi: aynı yanlış şıkları beklenenden çok paylaşan öğrenci çiftleri.
// Saf hesap; DOM'a ve ağa dokunmaz. Sonuç kanıt değildir, yalnızca inceleme önerisidir.
import { LET } from '../logic.js';
import { rowsInA, effKey } from './analiz.js';

/**
 * rows: değerlendirilmiş sonuçlar (ev, answers, no). Kitapçıklı sınavda cevaplar A sırasına çevrilir.
 * o: { plan (exam.salon), minOrtak (en az ortak yanlış, 5), z (eşik; verilmezse çift sayısına göre), sameHall (yalnız aynı salon), max (en çok çift, 200) }
 * Yöntem: i'nin yanlış yaptığı her soruda j'nin aynı yanlış şıkkı seçme olasılığı p = P(j bu soruda yanlış yapar) × (yanlışlar
 * içinde o şıkkın payı). P(j yanlış yapar), sorunun zorluğu ile j'nin genel yanlış oranından lojistik modelle tahmin edilir;
 * böylece zayıf öğrencilerin popüler çeldiriciyi birlikte seçmesi tek başına alarm üretmez.
 * Beklenen = Σp, varyans = Σp(1−p); z = (gözlenen − beklenen) / √varyans. İki yönden küçük olan z alınır (temkinli).
 * Çok sayıda çift karşılaştırıldığı için eşik çift sayısıyla yükselir (toplamda %5 yanlış alarm, en az 3,5):
 * 1000 öğrencide yaklaşık 5,6, 30 öğrencide 3,7.
 * Döner: { pairs:[{ a, b, ortak, beklenen, z, bos, ayniSalon, mesafe, seviye }], n, q, toplam, esik }
 */
export function pairThreshold(pairCount) {
  const p = 0.05 / Math.max(1, pairCount), t = Math.sqrt(-2 * Math.log(p));
  const z = t - (2.515517 + 0.802853 * t + 0.010328 * t * t) / (1 + 1.432788 * t + 0.189269 * t * t + 0.001308 * t * t * t);
  return Math.max(3.5, z);
}

/** Poisson-binom dağılımında P(X ≥ m): bağımsız denemelerin başarı olasılıkları ps. */
export function tailAtLeast(ps, m) {
  if (m <= 0) return 1;
  if (m > ps.length) return 0;
  let f = new Float64Array(ps.length + 1); f[0] = 1;
  ps.forEach((p, i) => { for (let k = i + 1; k >= 1; k--) f[k] = f[k] * (1 - p) + f[k - 1] * p; f[0] *= 1 - p; });
  let t = 0; for (let k = m; k < f.length; k++) t += f[k];
  return Math.min(1, t);
}

export function commonWrong(exam, rows, o = {}) {
  const minOrtak = o.minOrtak ?? 5, max = o.max ?? 200, plan = o.plan || null;
  const use = rowsInA(exam, rows.filter((x) => x.ev && x.ev.ok)), key = effKey(exam, 'A'), n = exam.n;
  const qs = []; for (let q = 0; q < n; q++) if (LET.includes(key[q] || '-')) qs.push(q);
  const K = qs.length, N = use.length;
  if (N < 3 || !K) return { pairs: [], n: N, q: K };
  // kodlar: 0–4 şık, -1 boş, -2 geçersiz
  const code = use.map((x) => { const a = new Int8Array(K); qs.forEach((q, k) => { const ch = x.answers[q] || ' '; a[k] = ch === ' ' ? -1 : ch === '*' ? -2 : LET.indexOf(ch); }); return a; });
  const keyIdx = qs.map((q) => LET.indexOf(key[q]));
  // soru başına yanlış oranı ve yanlışların şıklara dağılımı
  const wrongN = new Float64Array(K), share = qs.map(() => new Float64Array(LET.length));
  code.forEach((a) => { for (let k = 0; k < K; k++) if (a[k] >= 0 && a[k] !== keyIdx[k]) { wrongN[k]++; share[k][a[k]]++; } });
  share.forEach((row, k) => { for (let c = 0; c < row.length; c++) row[c] = wrongN[k] ? row[c] / wrongN[k] : 0; });
  // öğrencinin bir soruda yanlış yapma olasılığı: soru zorluğu + öğrencinin kendi yanlış eğilimi (lojistik)
  const lg = (v) => { v = Math.min(0.99, Math.max(0.01, v)); return Math.log(v / (1 - v)); };
  const wr = code.map((a) => { let w = 0; for (let k = 0; k < K; k++) if (a[k] >= 0 && a[k] !== keyIdx[k]) w++; return w / K; });
  const m = lg(wr.reduce((x, y) => x + y, 0) / N), qLg = Array.from(wrongN, (w) => lg(w / N));
  const pw = wr.map((w) => { const d = lg(w) - m, r = new Float64Array(K); for (let k = 0; k < K; k++) r[k] = 1 / (1 + Math.exp(-(qLg[k] + d))); return r; });
  const seat = (no) => (plan && plan.atama && plan.atama[no]) || null;
  let pc = 0;
  if (o.sameHall && plan) { const by = new Map(); use.forEach((x) => { const st = seat(x.no); if (st) by.set(st[0], (by.get(st[0]) || 0) + 1); }); for (const v of by.values()) pc += v * (v - 1) / 2; } else pc = N * (N - 1) / 2;
  const zEsik = o.z ?? pairThreshold(pc);
  const pairs = [];
  for (let i = 0; i < N; i++) {
    const ai = code[i], si = seat(use[i].no), pwi = pw[i];
    for (let j = i + 1; j < N; j++) {
      const sj = seat(use[j].no), ayniSalon = !!(si && sj && si[0] === sj[0]);
      if (o.sameHall && plan && !ayniSalon) continue;
      const aj = code[j], pwj = pw[j];
      let ortak = 0, bos = 0, ei = 0, vi = 0, ej = 0, vj = 0;
      for (let k = 0; k < K; k++) {
        const x = ai[k], y = aj[k], kk = keyIdx[k];
        if (x === -1 && y === -1) bos++;
        // i'nin yanlışında j'nin aynı şıkkı seçme olasılığı (ve tersi)
        if (x >= 0 && x !== kk) { const pp = pwj[k] * share[k][x]; ei += pp; vi += pp * (1 - pp); if (y === x) ortak++; }
        if (y >= 0 && y !== kk) { const pp = pwi[k] * share[k][y]; ej += pp; vj += pp * (1 - pp); }
      }
      if (ortak < minOrtak) continue;
      // süreklilik düzeltmesi (−0,5): az beklenen değerde normal yaklaşım fazla alarm vermesin
      const zi = vi > 0 ? (ortak - 0.5 - ei) / Math.sqrt(vi) : 0, zj = vj > 0 ? (ortak - 0.5 - ej) / Math.sqrt(vj) : 0, z = Math.min(zi, zj);
      if (z < zEsik - 1) continue;
      // Kesin kuyruk olasılığı (Poisson-binom, dinamik programlama): normal yaklaşım küçük beklenen değerde kuyruğu
      // küçümser ve fazla alarm verir. Karar kesin olasılıkla verilir: P(ortak ≥ gözlenen) < 0,05 / çift sayısı.
      const ppi = [], ppj = [];
      for (let k = 0; k < K; k++) {
        const x = ai[k], y = aj[k], kk = keyIdx[k];
        if (x >= 0 && x !== kk) ppi.push(pwj[k] * share[k][x]);
        if (y >= 0 && y !== kk) ppj.push(pwi[k] * share[k][y]);
      }
      const pKesin = Math.max(tailAtLeast(ppi, ortak), tailAtLeast(ppj, ortak));
      if (pKesin >= 0.05 / Math.max(1, pc)) continue;
      pairs.push({ a: use[i].no, b: use[j].no, ortak, beklenen: Math.max(ei, ej), z, p: pKesin, bos, ayniSalon, mesafe: ayniSalon ? Math.abs(si[1] - sj[1]) : null, seviye: pKesin < 0.05 / Math.max(1, pc) / 1000 ? 'yüksek' : pKesin < 0.05 / Math.max(1, pc) / 30 ? 'belirgin' : 'dikkat' });
    }
  }
  // etiket ve sıra kesin olasılıktan: normal yaklaşımın z'si kuyruğu küçümsediği için yalnızca bilgi amaçlı kalır
  pairs.sort((x, y) => x.p - y.p || y.ortak - x.ortak);
  return { pairs: pairs.slice(0, max), n: N, q: K, toplam: pairs.length, esik: zEsik };
}
