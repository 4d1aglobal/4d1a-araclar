// Basılı çemberlerden ince hizalama. Tarayıcı ya da DOM kullanmaz; logic.js içindeki alignMarks çağırır.
// Renkli baskıda çember gözle zor seçilir (birkaç gri ton) ama çevresi boyunca alınan ortalama tarama gürültüsünü bastırır.
// Bütün ölçümler alanın bir kez çıkarılmış küçük resminden yapılır; resmin adımı h = yuvarlak aralığı / 24.

const STEP = 3, RANGE = 9; // kaba arama: 3 h adımla, her yöne 9 adım (1,1 yuvarlak aralığı)
const K = 2 * RANGE + 1, S = K * K;
const JUMP = 0.12; // satırdan satıra bir adım oynamanın bedeli (bir satırın tam puanı 1)
const PRIOR = 0.1; // bir yuvarlak aralığı kaymanın satır başına bedeli
const POOL = 2; // kıvrımda aynı satırın yuvarlakları da birbirine göre kayar: her yuvarlağa ± 2 h pay
const VISIBLE = 0.01; // bunun altında çember taramada görünmüyor sayılır

const rank = (v, q) => Float64Array.from(v).sort()[Math.floor((v.length - 1) * q)];
/** rank(cells.map(f), q) değeri top'tan büyükse onu, değilse top'u döner; geçemeyeceği anlaşılınca kalanı hesaplamaz. */
const rankOver = (cells, q, f, top) => {
  const n = cells.length, k = Math.floor((n - 1) * q), v = new Float64Array(n); let low = 0;
  for (let i = 0; i < n; i++) { v[i] = f(cells[i]); if (!(v[i] > top) && ++low > k) return top; }
  return v.sort()[k];
};

/**
 * at(x, y): koyuluk 0–1; rows: satır × yuvarlak merkezleri; pitch: en yakın iki yuvarlağın aralığı; r: çember yarıçapı
 * (yaklaşık; known ise aynı kâğıtta ölçülmüş); seed: satır başına beklenen kayma; guess: işaretlerden bulunan kayma.
 * Döner: satır başına [dx, dy, kuskulu] (kuskulu 2: basılı çember yerinde değil), .r = ölçülen yarıçap. Çemberler görünmüyorsa null.
 */
export function trackRings(at, rows, pitch, r, seed, guess, known) {
  const n = rows.length, m = rows[0].length, h = pitch / 24;
  if (n < 5 || m < 2) return null;

  // alanın resmi; üstte ve altta bir satır ötesine de bakılacağı için pay oralarda geniştir
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  rows.forEach((row, i) => row.forEach((c) => { const x = c[0] + seed[i][0], y = c[1] + seed[i][1]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }));
  const padX = pitch * 1.8, padY = pitch * 3.1; x0 -= padX; y0 -= padY;
  const W = Math.ceil((x1 + padX - x0) / h) + 1, H = Math.ceil((y1 + padY - y0) / h) + 1, sharp = new Float32Array(W * H);
  for (let b = 0; b < H; b++) for (let a = 0; a < W; a++) sharp[b * W + a] = at(x0 + a * h, y0 + b * h);
  const pos = rows.map((row, i) => row.map((c) => Math.round((c[1] + seed[i][1] - y0) / h) * W + Math.round((c[0] + seed[i][0] - x0) / h)));

  // p noktası bir çemberin merkezi olsaydı: çember ile hemen dışındaki kâğıdın farkı. Çevrenin en açık yarısı sayılır,
  // çünkü soru numarası gibi yazılar çemberi her yönde kapatmaz.
  const ring = new Int32Array(64), out = new Int32Array(32), sec = new Float32Array(8);
  const circle = (R) => {
    for (let z = 0; z < 32; z++) {
      const c = Math.cos(z * Math.PI / 16), s = Math.sin(z * Math.PI / 16), d = (q) => Math.round(s * q / h) * W + Math.round(c * q / h);
      ring[2 * z] = d(R - h / 2); ring[2 * z + 1] = d(R + h / 2); out[z] = d(R + pitch * 0.12);
    }
  };
  const contrast = (im, p) => {
    for (let y = 0; y < 8; y++) {
      const a = y * 8, b = y * 4;
      sec[y] = im[p + ring[a]] + im[p + ring[a + 1]] + im[p + ring[a + 2]] + im[p + ring[a + 3]] + im[p + ring[a + 4]] + im[p + ring[a + 5]] + im[p + ring[a + 6]] + im[p + ring[a + 7]]
        - 2 * im[p + out[b]] - 2 * im[p + out[b + 1]] - 2 * im[p + out[b + 2]] - 2 * im[p + out[b + 3]];
    }
    let t = 0;
    for (let z = 0; z < 4; z++) { let lo = z; for (let y = z + 1; y < 8; y++) if (sec[y] < sec[lo]) lo = y; const e = sec[lo]; sec[lo] = sec[z]; sec[z] = e; t += e; }
    return t / 32;
  };

  // Satırların çember düzeyi: kenar sütunlar ve satır ortalamaları tamam mı?
  const judge = (lv, gap) => {
    const mid = lv.map((v) => v.reduce((p, t) => p + t, 0) / m), typ = rank(mid, 0.5);
    if (typ < VISIBLE || typ < 2 * rank(gap, 0.5)) return null; // çemberler gürültüden ayrılmıyor
    const low = 0.4 * typ, lost = mid[0] < low || mid[n - 1] < low;
    return lv.map((_, i) => {
      let l = 0, t = 0, w = 0, u = 0, c = 0; // kenar sütunlar (± 4 satır) ve satırın kendisi (± 1)
      for (let z = Math.max(0, i - 4); z <= Math.min(n - 1, i + 4); z++) { l += lv[z][0]; t += lv[z][m - 1]; w++; }
      for (let z = Math.max(0, i - 1); z <= Math.min(n - 1, i + 1); z++) { u += mid[z]; c++; }
      return lost || l / w < low || t / w < low || u / c < low;
    });
  };
  const result = (off, bad, R) => Object.assign(off.map((o, i) => [seed[i][0] + o[0] * h, seed[i][1] + o[1] * h, bad[i] ? 2 : false]), { r: R });
  const radii = []; for (let k = known ? -1 : -5; k <= (known ? 1 : 5); k++) { const rr = r + k * h * 0.75; if (rr >= pitch * 0.24 && rr <= pitch * 0.46) radii.push(rr); }
  if (!radii.length) return null;

  // Kısa yol: kâğıt düzse işaretlerden bulunan yerde bütün çemberler tamdır; arama yapılmaz.
  const near = (p) => { let t = -1; for (let b = -POOL; b <= POOL; b++) for (let a = -POOL; a <= POOL; a++) t = Math.max(t, contrast(sharp, p + b * W + a)); return t; };
  const g0 = guess.map((o, i) => [Math.round((o[0] - seed[i][0]) / h), Math.round((o[1] - seed[i][1]) / h)]);
  if (g0.every((o) => Math.hypot(o[0], o[1]) < 10)) {
    const here = pos.map((row, i) => row.map((p) => p + g0[i][1] * W + g0[i][0])), some = here.filter((_, i) => i % Math.max(1, Math.floor(n / 6)) === 0).flat();
    let R = 0, top = 0;
    for (const rr of radii) { circle(rr); const t = rank(some.map(near), 0.4); if (t > top) { top = t; R = rr; } }
    if (top >= 2 * VISIBLE) {
      circle(R);
      const lv = here.map((row) => row.map((p) => Math.min(near(p), top * 1.5))), gap = here.flat().map((p) => contrast(sharp, p + 12 * W + 12)), bad = judge(lv, gap);
      const typ = rank(lv.flat(), 0.5), sure = lv.every((v) => v.reduce((p, t) => p + t, 0) / m > 0.65 * typ);
      if (bad && sure && !bad.includes(true)) return Object.assign(guess.map((o) => [o[0], o[1], false]), { r: R });
    }
  }

  // Gerçek yarıçap: şablondaki yaklaşıktır, çember ise çok incedir. Alanın beş yerinde art arda üç satırın bütün yuvarlakları
  // aynı kaymada ne kadar çember gösteriyor? (Kalem işareti, harf ve yazı tek tek kalır.) Arama adımı çemberin kalınlığından
  // büyük olduğu için yumuşatılmış resimde bakılır.
  const soft = new Float32Array(W * H);
  for (let b = 1; b < H - 1; b++) for (let a = 1; a < W - 1; a++) { const q = b * W + a; soft[q] = (sharp[q - W - 1] + sharp[q - W] + sharp[q - W + 1] + sharp[q - 1] + sharp[q] + sharp[q + 1] + sharp[q + W - 1] + sharp[q + W] + sharp[q + W + 1]) / 9; }
  const parts = [0, 0.25, 0.5, 0.75, 1].map((z) => { const s = Math.floor((n - 3) * z); return pos.slice(s, s + 3).flat(); });
  const common = (cells) => { let top = 0; for (let b = -RANGE; b <= RANGE; b++) for (let a = -RANGE; a <= RANGE; a++) { const e = b * STEP * W + a * STEP; top = rankOver(cells, 0.4, (p) => contrast(soft, p + e), top); } return top; };
  let R = r, best = 0;
  for (const rr of radii) { circle(rr); const t = parts.reduce((s, c) => s + common(c), 0); if (t > best) { best = t; R = rr; } }
  circle(R); // hiç bulunamadıysa verilen yarıçapla denenir

  // bütün alanın çember resmi ve onun ± POOL h içindeki en iyi değerleri
  const raw = new Float32Array(W * H), g = Math.ceil((R + pitch * 0.12) / h) + 1;
  for (let b = g; b < H - g; b++) for (let a = g; a < W - g; a++) raw[b * W + a] = contrast(sharp, b * W + a);
  const widen = (src, step) => { const t = new Float32Array(W * H); for (let z = POOL * step; z < src.length - POOL * step; z++) { let u = src[z]; for (let k = step; k <= POOL * step; k += step) { if (src[z - k] > u) u = src[z - k]; if (src[z + k] > u) u = src[z + k]; } t[z] = u; } return t; };
  const map = widen(widen(raw, 1), W);
  // çemberin düzeyi: satırların en iyi yerindeki ortanca yuvarlak
  const levelOf = (row) => { let top = 0; for (let b = -RANGE; b <= RANGE; b++) for (let a = -RANGE; a <= RANGE; a++) { const e = b * STEP * W + a * STEP; top = rankOver(row, 0.4, (p) => map[p + e], top); } return top; };
  const ref = 0.8 * rank(pos.filter((_, i) => i % Math.max(1, Math.floor(n / 10)) === 0).map(levelOf), 0.5);
  if (ref < 0.8 * VISIBLE) return null;
  for (let q = 0; q < map.length; q++) { map[q] = Math.max(-ref, Math.min(ref * 1.5, map[q])); raw[q] = Math.max(-ref, Math.min(ref * 3, raw[q])); }

  // Her satırın her olası kaymadaki puanı, sonra bütün alan için kesintisiz en iyi yol (dinamik programlama): hizalama yarı
  // yolda komşu satıra atlayamaz, yana kayık bir yol da kenardaki çemberleri kaçırdığı için kaybeder.
  const score = pos.map((row) => {
    const v = new Float32Array(S);
    for (let b = 0; b < K; b++) for (let a = 0; a < K; a++) {
      let top = -1e9;
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { let t = 0; const e = ((b - RANGE) * STEP + y) * W + (a - RANGE) * STEP + x; for (let k = 0; k < m; k++) t += Math.min(ref, map[row[k] + e]); if (t > top) top = t; }
      v[b * K + a] = top / ref / m - PRIOR * ((a - RANGE) ** 2 + (b - RANGE) ** 2) / 64;
    }
    return v;
  });
  let sum = score[0]; const from = [];
  for (let i = 1; i < n; i++) {
    const nx = new Float32Array(S), fr = new Int16Array(S);
    for (let b = 0; b < K; b++) for (let a = 0; a < K; a++) {
      let top = -1e9, bi = 0;
      for (let db = -1; db <= 1; db++) for (let da = -1; da <= 1; da++) {
        const bb = b + db, aa = a + da; if (bb < 0 || aa < 0 || bb >= K || aa >= K) continue;
        const t = sum[bb * K + aa] - JUMP * (db * db + da * da); if (t > top) { top = t; bi = bb * K + aa; }
      }
      nx[b * K + a] = top + score[i][b * K + a]; fr[b * K + a] = bi;
    }
    sum = nx; from.push(fr);
  }
  let st = 0; for (let q = 1; q < S; q++) if (sum[q] > sum[st]) st = q;
  let way = new Array(n); // satır başına [dx, dy], h biriminde
  for (let i = n - 1; i >= 0; i--) { way[i] = [(st % K - RANGE) * STEP, (Math.floor(st / K) - RANGE) * STEP]; if (i) st = from[i - 1][st]; }

  // Yol tam bir satır kayıksa bir uçta çember eksik, öbür uçta fazladır: bütün alan o yöne taşınır.
  const line = (z, dx, dy) => {
    let top = -1;
    for (let db = -2; db <= 2; db++) for (let da = -2; da <= 2; da++) { let t = 0; for (const p of pos[z]) t += Math.max(0, map[p + (way[z][1] + dy + db) * W + way[z][0] + dx + da] || 0); top = Math.max(top, t / m); }
    return top;
  };
  const full = rank(rows.map((_, z) => line(z, 0, 0)), 0.5), rx = Math.round((rows[n - 1][0][0] - rows[0][0][0]) / (n - 1) / h), ry = Math.round((rows[n - 1][0][1] - rows[0][0][1]) / (n - 1) / h);
  const go = line(0, 0, 0) < 0.5 * full && line(n - 1, rx, ry) > 0.6 * full ? 1 : line(n - 1, 0, 0) < 0.5 * full && line(0, -rx, -ry) > 0.6 * full ? -1 : 0;
  if (go) way = way.map((o) => [o[0] + go * rx, o[1] + go * ry]);

  // İnce ayar h adımıyla iki turda: önce komşu satırlarla birlikte, sonra bulunan yerlerin çevresinde satır ağırlıklı.
  // Genişletilmiş resim yolu tutar, keskin resim çemberin tam ortasını seçer.
  const tune = (path, self) => path.map((c, i) => {
    let top = -1e9, o = c;
    for (let db = -2; db <= 2; db++) for (let da = -2; da <= 2; da++) {
      let t = 0;
      for (let z = Math.max(0, i - 1); z <= Math.min(n - 1, i + 1); z++) for (const p of pos[z]) { const e = p + (path[z][1] + db) * W + path[z][0] + da; t += (z === i ? self : 1) * (raw[e] + map[e]); }
      if (t > top) { top = t; o = [c[0] + da, c[1] + db]; }
    }
    return o;
  });
  const fine = tune(tune(way, 1), 2);
  const level = (d) => fine.map((o, i) => pos[i].map((p) => map[p + (o[1] + d) * W + o[0] + d] || 0)), bad = judge(level(0), level(12).flat());
  if (!bad) return null;
  // h'nin altındaki pay: en iyi noktayla iki yanından geçen parabolün tepesi
  const peak = (i, o, step) => { const v = [-1, 0, 1].map((d) => pos[i].reduce((t, p) => t + raw[p + o[1] * W + o[0] + d * step], 0)), c = 2 * v[1] - v[0] - v[2]; return c > 0 ? Math.max(-0.5, Math.min(0.5, (v[2] - v[0]) / 2 / c)) : 0; };
  return result(fine.map((o, i) => [o[0] + peak(i, o, 1), o[1] + peak(i, o, W)]), bad, R);
}
