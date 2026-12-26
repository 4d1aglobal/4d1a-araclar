// Başka yayınevlerinin ve kurumların optik formlarını "form şablonu" ile okur.
// Şablon, boş formun bir taramasından kurum panelinde elle tanımlanır: hizalama işaretleri (siyah kareler)
// ve alanlar (cevaplar, öğrenci numarası, kitapçık türü, ad soyad kutusu). Koordinatlar şablon resminin pikselleridir.
// Saf hesap; DOM'a ve ağa dokunmaz. Kâğıt bilgisayardan çıkmaz.
import { FILL, MAYBE, edgeTraces, longerNos, sureDigit, isBilevel, project, digitOf, joinDigits, gradeRows, alignMarks } from './logic.js';

/* ---------- şablon geometrisi ---------- */
const lerp = (p, a, b, s, t) => [p[0] + a[0] * s + b[0] * t, p[1] + a[1] * s + b[1] * t];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const len = (v) => Math.hypot(v[0], v[1]);

/** Alanın yuvarlak merkezleri. cevap: [soru][şık], numara: [hane][rakam], kitapçık: [seçenek]. */
export function fieldCenters(f) {
  if (f.tur === 'cevap') {
    const a = f.sik > 1 ? sub(f.p2, f.p1) : [0, 0], b = f.adet > 1 ? sub(f.p3, f.p1) : [0, 0], out = [];
    for (let i = 0; i < f.adet; i++) { const row = []; for (let k = 0; k < f.sik; k++) row.push(lerp(f.p1, a, b, f.sik > 1 ? k / (f.sik - 1) : 0, f.adet > 1 ? i / (f.adet - 1) : 0)); out.push(row); }
    return out;
  }
  if (f.tur === 'numara') {
    const a = f.hane > 1 ? sub(f.p2, f.p1) : [0, 0], b = sub(f.p3, f.p1), out = [];
    for (let c = 0; c < f.hane; c++) { const col = []; for (let d = 0; d < 10; d++) col.push(lerp(f.p1, a, b, f.hane > 1 ? c / (f.hane - 1) : 0, d / 9)); out.push(col); }
    return out;
  }
  if (f.tur === 'kitapcik') {
    const m = f.secenek.length, a = sub(f.p2, f.p1), out = [];
    for (let k = 0; k < m; k++) out.push(lerp(f.p1, a, [0, 0], k / (m - 1), 0));
    return out;
  }
  return [];
}
/** Alandaki yuvarlak yarıçapı (şablon pikseli): komşu yuvarlak aralığının bir kısmı. */
export function fieldRadius(f) {
  const ps = [];
  if (f.tur === 'cevap') { if (f.sik > 1) ps.push(len(sub(f.p2, f.p1)) / (f.sik - 1)); if (f.adet > 1) ps.push(len(sub(f.p3, f.p1)) / (f.adet - 1)); }
  if (f.tur === 'numara') { if (f.hane > 1) ps.push(len(sub(f.p2, f.p1)) / (f.hane - 1)); ps.push(len(sub(f.p3, f.p1)) / 9); }
  if (f.tur === 'kitapcik') ps.push(len(sub(f.p2, f.p1)) / (f.secenek.length - 1));
  const p = ps.length ? Math.min(...ps) : 20;
  return f.r || p * 0.36;
}
/** Alandaki en yakın iki yuvarlağın aralığı (şablon pikseli). */
export function fieldPitch(f) {
  const C = fieldCenters(f), d = [];
  if (C.length > 1) d.push(len(sub(C[1][0], C[0][0]))); if (C[0].length > 1) d.push(len(sub(C[0][1], C[0][0])));
  return d.length ? Math.min(...d) : fieldRadius(f) / 0.36;
}
/** Şablonun özeti: soru sayısı, şık sayısı, alanların merkezleri. */
export function templateInfo(tpl) {
  let n = 0, choices = 0, numara = null, kitapcik = null, ad = null;
  const cevap = [];
  for (const f of tpl.alanlar || []) {
    if (f.tur === 'cevap') { cevap.push(f); n = Math.max(n, f.bas + f.adet - 1); choices = Math.max(choices, f.sik); }
    else if (f.tur === 'numara') numara = f;
    else if (f.tur === 'kitapcik') kitapcik = f;
    else if (f.tur === 'ad') ad = f;
  }
  return { n, choices, cevap, numara, kitapcik, ad };
}
/** Şablonda eksik ya da çelişkili ne var? Döner: hata metinleri (boşsa şablon kullanılabilir). */
export function templateProblems(tpl) {
  const e = [], info = templateInfo(tpl), seen = new Map();
  if (tpl.izli) { if (!tpl.izli.izler || tpl.izli.izler.length < 8) e.push('Formun kenarında zamanlama izleri bulunamadı; boş formu düz ve tam tarayın.'); }
  else if ((tpl.isaretler || []).length < 2) e.push('En az iki hizalama işareti seçin (tercihen dört köşeye yakın).');
  if (!info.cevap.length) e.push('En az bir cevap alanı tanımlayın.');
  for (const f of info.cevap) for (let q = f.bas; q < f.bas + f.adet; q++) {
    if (seen.has(q)) { e.push(`${q}. soru iki alanda birden var.`); break; }
    seen.set(q, f);
  }
  for (let q = 1; q <= info.n; q++) if (!seen.has(q)) { e.push(`${q}. soru hiçbir alanda yok; soru numaraları arada boşluk bırakmamalı.`); break; }
  return e;
}

/* ---------- görüntü yardımcıları ---------- */
/** RGBA'dan gri. kanal 'kirmizi': kırmızı/pembe basılı yuvarlakları silen kırmızı kanal (kurşun kalem kalır). */
export function grayFromRgba(d, w, h, kanal) {
  const g = new Uint8Array(w * h);
  if (kanal === 'kirmizi') for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = d[i];
  else for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
  return g;
}

/**
 * (x, y) çevresindeki pencerede dolu koyu lekeleri bulur. Döner: [{x, y, a, m, fill}] (merkez, alan, ortalama gri, kutu doluluğu).
 * Eşik pencereye göre seçilir; düşük karşıtlıkta boş dizi döner.
 */
export function blobsNear(g, w, h, x, y, rad, frac = 0.5) {
  const x0 = Math.max(0, Math.round(x - rad)), x1 = Math.min(w - 1, Math.round(x + rad)), y0 = Math.max(0, Math.round(y - rad)), y1 = Math.min(h - 1, Math.round(y + rad));
  const ww = x1 - x0 + 1, hh = y1 - y0 + 1; if (ww < 3 || hh < 3) return [];
  const hist = new Uint32Array(256); for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) hist[g[yy * w + xx]]++;
  const tot = ww * hh; let c = 0, lo = 0, hi = 255;
  for (let v = 0; v < 256; v++) { c += hist[v]; if (c >= tot * 0.01) { lo = v; break; } }
  c = 0; for (let v = 0; v < 256; v++) { c += hist[v]; if (c >= tot * 0.9) { hi = v; break; } }
  if (hi - lo < 50) return [];
  const thr = lo + (hi - lo) * frac, seen = new Uint8Array(ww * hh), out = [];
  for (let sy = 0; sy < hh; sy++) for (let sx = 0; sx < ww; sx++) {
    if (seen[sy * ww + sx] || g[(sy + y0) * w + sx + x0] >= thr) continue;
    const st = [sx, sy]; seen[sy * ww + sx] = 1; let a = 0, mx = 0, my = 0, sum = 0, bx0 = sx, bx1 = sx, by0 = sy, by1 = sy;
    while (st.length) {
      const py = st.pop(), px = st.pop(), v = g[(py + y0) * w + px + x0]; a++; mx += px; my += py; sum += v;
      if (px < bx0) bx0 = px; if (px > bx1) bx1 = px; if (py < by0) by0 = py; if (py > by1) by1 = py;
      if (px > 0 && !seen[py * ww + px - 1] && g[(py + y0) * w + px - 1 + x0] < thr) { seen[py * ww + px - 1] = 1; st.push(px - 1, py); }
      if (px < ww - 1 && !seen[py * ww + px + 1] && g[(py + y0) * w + px + 1 + x0] < thr) { seen[py * ww + px + 1] = 1; st.push(px + 1, py); }
      if (py > 0 && !seen[(py - 1) * ww + px] && g[(py - 1 + y0) * w + px + x0] < thr) { seen[(py - 1) * ww + px] = 1; st.push(px, py - 1); }
      if (py < hh - 1 && !seen[(py + 1) * ww + px] && g[(py + 1 + y0) * w + px + x0] < thr) { seen[(py + 1) * ww + px] = 1; st.push(px, py + 1); }
    }
    if (a < 6) continue;
    const bw = bx1 - bx0 + 1, bh = by1 - by0 + 1;
    out.push({ x: x0 + mx / a, y: y0 + my / a, a, m: sum / a, fill: a / (bw * bh), bw, bh, bx: x0 + bx0, by: y0 + by0, edge: bx0 === 0 || by0 === 0 || bx1 === ww - 1 || by1 === hh - 1 });
  }
  return out;
}
/** Tıklanan yerdeki hizalama işaretini (dolu, kareye yakın koyu leke) bulur. Bulamazsa null. */
export function snapMark(g, w, h, x, y, rad) {
  const bs = blobsNear(g, w, h, x, y, rad).filter((b) => b.fill > 0.55 && b.bw / b.bh < 4 && b.bh / b.bw < 4 && b.a >= 20);
  if (!bs.length) return null;
  bs.sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y));
  return bs[0];
}
/**
 * Tıklanan yuvarlağın merkezini bulur: tıklanan noktayı çevreleyen basılı halkanın (ya da dolu yuvarlağın) kutusunun ortası.
 * İçindeki harf ya da rakam ayrı leke olduğu için sonucu kaydırmaz. Uygun halka yoksa tıklanan nokta döner. rad: yaklaşık yarıçap.
 */
export function snapBubble(g, w, h, x, y, rad) {
  const ring = (frac) => blobsNear(g, w, h, x, y, rad * 2.3, frac).filter((b) => !b.edge && b.bw <= rad * 3 && b.bh <= rad * 3 && b.bw >= rad * 0.8 && b.bh >= rad * 0.8
    && x >= b.bx - 1 && x <= b.bx + b.bw && y >= b.by - 1 && y <= b.by + b.bh);
  // ince ve açık gri basılı halkalar orta eşikte kesik kesik kalır (yay parçası halkanın yerine geçebilir): kâğıda yakın
  // eşikte de bak, en geniş ve kareye en yakın kutuyu (tam halkayı) seç
  const bs = [...ring(0.5), ...ring(0.65), ...ring(0.8)];
  if (!bs.length) return [x, y];
  bs.sort((p, q) => q.bw * q.bh * Math.min(q.bw / q.bh, q.bh / q.bw) - p.bw * p.bh * Math.min(p.bw / p.bh, p.bh / p.bw)); // en dıştaki (halka)
  const b = bs[0];
  return [Math.round((b.bx + (b.bw - 1) / 2) * 10) / 10, Math.round((b.by + (b.bh - 1) / 2) * 10) / 10];
}

/* ---------- hizalama ---------- */
/** Şablon → tarama dönüşümü (en küçük kareler). 3+ nokta: afin, 2 nokta: benzerlik. H biçimi logic.project ile uyumlu. */
export function fitTransform(src, dst) {
  const n = src.length;
  if (n >= 3) {
    // [x y 1] · [a b c]ᵀ = u ; normal denklemler
    const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], U = [0, 0, 0], V = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const r = [src[i][0], src[i][1], 1];
      for (let p = 0; p < 3; p++) { for (let q = 0; q < 3; q++) M[p][q] += r[p] * r[q]; U[p] += r[p] * dst[i][0]; V[p] += r[p] * dst[i][1]; }
    }
    const a = solve3(M, U), b = solve3(M, V);
    if (a && b) return [a[0], a[1], a[2], b[0], b[1], b[2], 0, 0, 1];
  }
  if (n >= 2) {
    const [p, q] = src, [P, Q] = dst, dx = q[0] - p[0], dy = q[1] - p[1], DX = Q[0] - P[0], DY = Q[1] - P[1], d2 = dx * dx + dy * dy;
    if (d2 < 1) return null;
    const s = (dx * DX + dy * DY) / d2, t = (dx * DY - dy * DX) / d2; // u = s·x − t·y + c, v = t·x + s·y + f
    return [s, -t, P[0] - s * p[0] + t * p[1], t, s, P[1] - t * p[0] - s * p[1], 0, 0, 1];
  }
  return null;
}
function solve3(M, b) {
  const A = M.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < 3; i++) {
    let m = i; for (let j = i + 1; j < 3; j++) if (Math.abs(A[j][i]) > Math.abs(A[m][i])) m = j;
    [A[i], A[m]] = [A[m], A[i]]; if (Math.abs(A[i][i]) < 1e-9) return null;
    for (let j = i + 1; j < 3; j++) { const f = A[j][i] / A[i][i]; for (let k = i; k < 4; k++) A[j][k] -= f * A[i][k]; }
  }
  const x = [0, 0, 0];
  for (let i = 2; i >= 0; i--) { let s = A[i][3]; for (let j = i + 1; j < 3; j++) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; }
  return x;
}

/**
 * Şablonun hizalama işaretlerini taramada arar ve dönüşümü kurar. rot180: kâğıt ters taranmış olabilir.
 * Döner: {H, found, resid} ya da null.
 */
function align(g, w, h, tpl, rot180) {
  const sx = w / tpl.tw, sy = h / tpl.th, rad = Math.max(w, h) * 0.045, found = [];
  for (const m of tpl.isaretler) {
    const px = rot180 ? (tpl.tw - m.x) * sx : m.x * sx, py = rot180 ? (tpl.th - m.y) * sy : m.y * sy, ea = m.a * sx * sy;
    const bs = blobsNear(g, w, h, px, py, rad).filter((b) => b.fill > 0.5 && b.a > ea * 0.35 && b.a < ea * 2.8);
    if (!bs.length) continue;
    bs.sort((p, q) => Math.hypot(p.x - px, p.y - py) - Math.hypot(q.x - px, q.y - py));
    found.push({ src: [m.x, m.y], dst: [bs[0].x, bs[0].y], m: bs[0].m });
  }
  if (found.length < 2) return null;
  let use = found.slice(), H = null, resid = [];
  for (;;) {
    H = fitTransform(use.map((f) => f.src), use.map((f) => f.dst)); if (!H) return null;
    resid = use.map((f) => { const p = project(H, f.src[0], f.src[1]); return Math.hypot(p[0] - f.dst[0], p[1] - f.dst[1]); });
    const worst = resid.indexOf(Math.max(...resid));
    // 3'ten fazla işaret varsa tutarsız olanı (yanlış lekeyi) at ve yeniden kur
    if (resid[worst] > Math.max(w, h) * 0.006 && use.length > 3) { use.splice(worst, 1); continue; }
    break;
  }
  // dönüşüm makul mü: ölçek ve dönme sınırlı olmalı
  const scx = Math.hypot(H[0], H[3]) / sx, scy = Math.hypot(H[1], H[4]) / sy, ang = Math.atan2(H[3], H[0]);
  const angOk = rot180 ? Math.abs(Math.abs(ang) - Math.PI) < 0.25 : Math.abs(ang) < 0.25;
  if (scx < 0.6 || scx > 1.6 || scy < 0.6 || scy > 1.6 || !angOk) return null;
  return { H, found: use, total: tpl.isaretler.length, resid: Math.max(...resid, 0), black: use.reduce((s, f) => s + f.m, 0) / use.length };
}

/* ---------- formun imzası ---------- */
// Boş formun kaba bir koyuluk haritası (SW × SH hücre). Okurken iki yön (düz / ters) arasında seçim yapmaya ve
// yanlış formu (başka yayınevinin kâğıdını) fark etmeye yarar. Hücre değeri 0–255 ortalama gri.
const SW = 24, SH = 34;
function cellMeans(sample) {
  const out = [];
  for (let j = 0; j < SH; j++) for (let i = 0; i < SW; i++) {
    let s = 0; for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) s += sample((i + (a + 0.5) / 4) / SW, (j + (b + 0.5) / 4) / SH);
    out.push(Math.round(s / 16));
  }
  return out;
}
/** Şablon resminden imza (şablon pikseli = resim pikseli). */
export function templateSignature(g, w, h) { return cellMeans((u, v) => g[Math.min(h - 1, Math.floor(v * h)) * w + Math.min(w - 1, Math.floor(u * w))]); }
function signatureScore(g, w, h, H, tpl) {
  if (!tpl.imza || tpl.imza.length !== SW * SH) return null;
  const got = cellMeans((u, v) => { const p = project(H, u * tpl.tw, v * tpl.th), ix = Math.round(p[0]), iy = Math.round(p[1]); return (ix < 0 || iy < 0 || ix >= w || iy >= h) ? 255 : g[iy * w + ix]; });
  // Pearson korelasyonu; gölge, kırışık ve kalem işaretleri basılı düzeni bastırmasın diye yalnız yerel koyuluk karşılaştırılır
  const A = localDark(got), B = localDark(tpl.imza), n = A.length, ma = A.reduce((s, x) => s + x, 0) / n, mb = B.reduce((s, x) => s + x, 0) / n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { const p = A[i] - ma, r = B[i] - mb; sab += p * r; saa += p * p; sbb += r * r; }
  return saa && sbb ? sab / Math.sqrt(saa * sbb) : 0;
}
/** Hücrelerin çevrelerindeki kâğıda göre koyuluğu; en çok 6 gri düzeyinde kırpılır (dolu yuvarlak ile harf aynı sayılır). */
function localDark(m) {
  return m.map((v, i) => {
    const x = i % SW, y = (i - x) / SW, c = [];
    for (let yy = Math.max(0, y - 2); yy <= Math.min(SH - 1, y + 2); yy++) for (let xx = Math.max(0, x - 2); xx <= Math.min(SW - 1, x + 2); xx++) c.push(m[yy * SW + xx]);
    c.sort((p, r) => p - r); return Math.min(6, Math.max(0, c[Math.floor(c.length * 0.8)] - v));
  });
}

/* ---------- okuma ---------- */
function discMean(g, w, h, H, cx, cy, r) {
  let s = 0, n = 0; const st = Math.max(0.5, r / 5);
  for (let dy = -r; dy <= r; dy += st) for (let dx = -r; dx <= r; dx += st) {
    if (dx * dx + dy * dy > r * r) continue;
    const p = project(H, cx + dx, cy + dy), ix = Math.round(p[0]), iy = Math.round(p[1]);
    s += (ix < 0 || iy < 0 || ix >= w || iy >= h) ? 255 : g[iy * w + ix]; n++;
  }
  return n ? s / n : 255;
}

/** Satırın çevresindeki kâğıt beyazı: yuvarlakların arasından ve kenarlarından alınan örneklerin parlak olanı. */
function localWhite(g, w, h, H, row, pitch) {
  const v = [], x0 = row[0][0] - pitch * 0.5, x1 = row[row.length - 1][0] + pitch * 0.5, y0 = Math.min(...row.map((c) => c[1])), y1 = Math.max(...row.map((c) => c[1]));
  for (let y = y0 - pitch * 0.45; y <= y1 + pitch * 0.45; y += pitch * 0.15) for (let x = x0; x <= x1; x += pitch * 0.15) {
    const p = project(H, x, y), ix = Math.round(p[0]), iy = Math.round(p[1]); if (ix >= 0 && iy >= 0 && ix < w && iy < h) v.push(g[iy * w + ix]);
  }
  v.sort((p, q) => p - q); return v.length ? v[Math.floor(v.length * 0.85)] : 255;
}

/**
 * Taranan sayfayı şablona göre okur. gray: Uint8Array (şablonun kanalıyla üretilmiş). Döner: logic.readPage ile aynı biçimde sonuç
 * ve inceleme için geo (soru başına şık merkezleri ve yarıçap, şablon pikseli).
 */
export function readWithTemplate(g, w, h, tpl) {
  const probs = templateProblems(tpl);
  if (probs.length) return { ok: false, error: 'Form şablonu eksik: ' + probs[0] };
  // düz ve ters (180°) yerleşimi dene; işaretler simetrik olabileceği için seçimi formun imzası yapar
  const cands = [align(g, w, h, tpl, false), align(g, w, h, tpl, true)].filter(Boolean);
  for (const c of cands) c.sig = signatureScore(g, w, h, c.H, tpl);
  const al = cands.sort((p, q) => (q.sig != null && p.sig != null ? q.sig - p.sig : 0) || q.found.length - p.found.length || p.resid - q.resid)[0];
  if (!al) return { ok: false, error: 'Formun hizalama işaretleri bulunamadı. Kâğıt bu şablonun formu mu, işaretler taramada görünüyor mu?' };
  if (al.sig != null && al.sig < 0.2) return { ok: false, error: 'Kâğıt bu form şablonuna benzemiyor. Sınavın formu doğru mu seçildi?' };
  const H = al.H, info = templateInfo(tpl);
  // beyaz: alanların çevresindeki kâğıt; siyah: hizalama işaretleri
  const ws = [];
  for (let y = 0.05; y < 0.96; y += 0.03) for (let x = 0.05; x < 0.96; x += 0.03) {
    const p = project(H, x * tpl.tw, y * tpl.th), ix = Math.round(p[0]), iy = Math.round(p[1]);
    if (ix >= 0 && iy >= 0 && ix < w && iy < h) ws.push(g[iy * w + ix]);
  }
  ws.sort((p, q) => p - q);
  const white = ws[Math.floor(ws.length * 0.9)] || 255, black = Math.min(al.black, white - 1), span = white - black;
  if (span < 40) return { ok: false, error: 'Taramanın karşıtlığı çok düşük; daha koyu ya da gri tonlamalı tarayın.' };
  const dk = (v) => { const t = (white - v) / span; return t < 0 ? 0 : t > 1 ? 1 : t; };

  const [h0, h1, h2, h3, h4, h5, h6, h7] = H; // project() ile aynı hesap; milyonlarca kez çağrılır
  const at = (x, y) => { const z = h6 * x + h7 * y + 1, ix = Math.round((h0 * x + h1 * y + h2) / z), iy = Math.round((h3 * x + h4 * y + h5) / z); return (ix < 0 || iy < 0 || ix >= w || iy >= h) ? 0 : dk(g[iy * w + ix]); };
  // cevaplar: yuvarlak yerleri kâğıdın kıvrımına göre bölge bölge düzeltilir, koyuluk satırın kendi beyazına göre ölçülür
  // (gölge); eşik kâğıttaki kaleme uyar. Basılı harflerin koyuluğu şıktan şıka değiştiği için taban şık başınadır.
  const answers = new Array(info.n), geo = new Array(info.n), groups = new Map(); let shift = 0, cemberR = 0; // cemberR: ölçülen çember yarıçapı / yuvarlak aralığı
  for (const f of info.cevap) {
    const C = fieldCenters(f), r = fieldRadius(f), sr = r * 0.62, pitch = fieldPitch(f), off = alignMarks(at, C, pitch, cemberR ? cemberR * pitch : r, null, !!cemberR); if (off.r) cemberR = off.r / pitch;
    const G = groups.get(f.sik) || { vals: [], genis: [], kuskulu: [], q: [] }; groups.set(f.sik, G);
    C.forEach((row, i) => {
      const [dx, dy] = off[i], moved = row.map((c) => [c[0] + dx, c[1] + dy]); shift = Math.max(shift, Math.hypot(dx, dy) / pitch);
      const wl = localWhite(g, w, h, H, moved, pitch), k = wl > black + 10 ? white / wl : 1;
      G.vals.push(moved.map((c) => dk(discMean(g, w, h, H, c[0], c[1], sr) * k))); G.genis.push(moved.map((c) => dk(discMean(g, w, h, H, c[0], c[1], Math.min(r * 1.15, pitch * 0.48)) * k))); G.kuskulu.push(off[i][2]); G.q.push(f.bas - 1 + i);
      geo[f.bas - 1 + i] = { c: moved, r };
    });
  }
  let gain = 1, lim = 1;
  for (const [sik, G] of groups) {
    const gr = gradeRows(G.vals, sik, { genis: G.genis, kuskulu: G.kuskulu }); gr.answers.forEach((a, i) => { answers[G.q[i]] = a; });
    if (G.vals.length >= 8) { gain = gr.gain; lim = Math.min(lim, gr.fl.lim); }
  }
  let noUzun = [];
  const noCols = [], soft = Math.max(gain, lim < 1 ? MAYBE / (1.3 * Math.max(0.045, lim)) : 0);
  const marks = []; // numara ve kitapçıkta okunan yuvarlaklar (deneme görünümü için)
  if (info.numara) {
    const f = info.numara, sr = fieldRadius(f) * 0.62, C = fieldCenters(f), pitch = fieldPitch(f);
    // rakam satırları da cevaplar gibi kâğıdın kıvrımına ve gölgesine göre düzeltilir
    const off = alignMarks(at, C[0].map((_, d) => C.map((col) => col[d])), pitch, sr / 0.62);
    C.forEach((col) => col.forEach((c, d) => { c[0] += off[d][0]; c[1] += off[d][1]; }));
    const wk = C[0].map((_, d) => { const wl = localWhite(g, w, h, H, C.map((col) => col[d]), pitch); return wl > black + 10 ? white / wl : 1; });
    const all = C.map((col) => col.map((c, d) => dk(discMean(g, w, h, H, c[0], c[1], sr) * wk[d])));
    // basılı rakamların koyuluğu farklıdır (8, 1'den koyu): soluk işaret, aynı rakamın öteki sütunlardaki boş hâline göre aranır
    const print = all[0].map((_, d) => all.map((dv) => dv[d]).sort((p, q) => p - q)[Math.floor((all.length - 1) / 4)]);
    const genis = C.map((col) => col.map((c, d) => dk(discMean(g, w, h, H, c[0], c[1], Math.min(sr / 0.62 * 1.15, pitch * 0.48)) * wk[d]))), kenarda = edgeTraces(genis);
    for (let ci = 0; ci < C.length; ci++) {
      const col = C[ci], dv = all[ci], bs = dv.slice().sort((p, q) => p - q)[4];
      noCols.push(sureDigit(digitOf(dv.map((v) => (v - bs) * gain), dv.map((v, d) => (v - (all.length >= 3 ? Math.max(bs, Math.min(print[d], bs + 0.15)) : bs)) * soft)), off.map((o) => o[2])));
      if (kenarda[ci] && noCols[ci] === ' ') noCols[ci] = '?';
      dv.forEach((v, d) => { if ((v - bs) * gain >= FILL) marks.push({ c: col[d], r: sr / 0.62 }); });
    }
    noUzun = longerNos(genis, noCols);
  }
  let booklet = '';
  if (info.kitapcik) {
    const f = info.kitapcik, C = fieldCenters(f), sr = fieldRadius(f) * 0.62, bv = C.map((c) => dk(discMean(g, w, h, H, c[0], c[1], sr)));
    const base = Math.min(...bv), hits = bv.map((v, k) => ((v - base) * gain >= FILL ? k : -1)).filter((k) => k >= 0);
    // hepsi aynı koyulukta (hepsi boş ya da hepsi karalanmış) olabilir: en küçüğe göre bak, birden çoksa '?'
    for (const k of hits) marks.push({ c: C[k], r: sr / 0.62 });
    booklet = hits.length === 1 ? f.secenek[hits[0]] : hits.length > 1 ? '?' : '';
  }
  // siyah beyaz (1 bit) taramada açık işaret pikselleri tümden kaybolur; okuyucu bunu göremez, kullanıcı uyarılır
  const ok = []; answers.forEach((a, i) => { if (a && a.st === 'ok') ok.push(geo[i].c[a.pick]); });
  const sb = span >= 250 && isBilevel({ px: (x, y) => { const p = project(H, x, y); return g[Math.min(h - 1, Math.max(0, Math.round(p[1]))) * w + Math.min(w - 1, Math.max(0, Math.round(p[0])))]; } }, ok, fieldRadius(info.cevap[0]) * 0.45);
  const warn = al.found.length < al.total ? `${al.total} hizalama işaretinden ${al.found.length} tanesi bulundu.` : '';
  return { ok: true, n: info.n, choices: info.choices, cfgOk: true, answers, no: joinDigits(noCols), noUzun, booklet, H, geo, marks, warn, kalite: { kontrast: Math.round(span), sb, kayma: shift > 0.3 ? 1.2 : 0 } };
}
