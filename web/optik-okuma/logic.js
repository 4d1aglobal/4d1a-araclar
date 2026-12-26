// Optik okuma çekirdeği: cevap kâğıdının düzeni, taranan sayfanın okunması ve puanlama.
// Saf hesap; DOM'a ve ağa dokunmaz. Ölçüler milimetredir (A4: 210 × 297).
import { trackRings } from './cember.js';
var PW = 210, PH = 297, MK = 7;
var MC = [[12, 12], [198, 12], [198, 285], [12, 285]]; // sol üst, sağ üst, sağ alt, sol alt
var ORI = { x: 21, y: 9.5, w: 14, h: 5 };
var BIT = { x0: 44, pitch: 5, y: 12, size: 4, count: 11 };
var NAME = { x: 18, y: 31, w: 98, h: 12 };
var NO = { x0: 150, dx: 6, y0: 41, dy: 4.5, r: 1.9, cols: 6 };
var ANS = { x0: 20, bw: 44, first: 11.5, dx: 6.3, y0: 95, dy: 7, gap: 2, r: 2.2, perCol: 25, samp: 1.5, num: 3.1, let: 2.6 };
// 100'den fazla soru (en çok 120: TYT, KPSS) için sütun başına 30 soruluk sık düzen. Düzen soru sayısından anlaşılır.
var ANS2 = { x0: 20, bw: 44, first: 11.5, dx: 6.3, y0: 92, dy: 5.7, gap: 1.4, r: 1.95, perCol: 30, samp: 1.3, num: 2.8, let: 2.3 };
var MAXQ = 120;
function geom(n) { return n > 100 ? ANS2 : ANS; }
var BOOK = { x0: 126, dx: 10, y: 33, r: 2.2 }; // kitapçık türü yuvarlakları (A, B); yalnızca kitapçıklı formda basılır
// Dört kitapçıklı (A–D) sınavın formu. Hangi düzenin basıldığını sınav ayarı söyler (okurken fallback.books = 4);
// iki kitapçıklı formun yerleşimi değişmediği için daha önce basılmış A/B formları aynen okunur.
var BOOK4 = { x0: 122, dx: 6, y: 33, r: 2.0 };
var BOOKS = 'ABCD';
function bookGeom(nb) { return nb === 4 ? BOOK4 : BOOK; }
// Öğrenciye özel formda karekod kutusu (mm). İçinde yalnızca sınav kodu, öğrenci numarası ve kitapçık türü bulunur; ad yok (KVKK).
var QRB = { x: 122, y: 59, s: 18 };
var QR_TAG = '4D1A-OK1';
var LET = 'ABCDE';
var FILL = 0.30, MAYBE = 0.14;

/* q. sorunun k. şıkkının merkezi (mm). n: kâğıttaki soru sayısı (verilmezse 100'lük düzen) */
function bubble(q, k, n) {
  var G = geom(n || 0), b = Math.floor(q / G.perCol), row = q % G.perCol;
  return [G.x0 + G.bw * b + G.first + G.dx * k, G.y0 + G.dy * row + G.gap * Math.floor(row / 5)];
}
function digitBubble(c, d) { return [NO.x0 + NO.dx * c, NO.y0 + NO.dy * d]; }
function bookletBubble(k, nb) { var G = bookGeom(nb); return [G.x0 + G.dx * k, G.y]; }
function configBits(n, choices) {
  var bits = [1], par = 0, i;
  for (i = 6; i >= 0; i--) { var b = (n >> i) & 1; bits.push(b); par ^= b; }
  var c = choices === 5 ? 1 : 0; bits.push(c); par ^= c;
  bits.push(par); bits.push(1);
  return bits;
}

/* Formun çizim listesi: rect, circle, text. opts.booklet: kitapçık türü alanını bas (true / 2: A–B, 4: A–D) */
function formPrims(n, choices, title, opts) {
  var p = [], i, k, c, d;
  for (i = 0; i < 4; i++) p.push({ t: 'rect', x: MC[i][0] - MK / 2, y: MC[i][1] - MK / 2, w: MK, h: MK, fill: '#000' });
  p.push({ t: 'rect', x: ORI.x, y: ORI.y, w: ORI.w, h: ORI.h, fill: '#000' });
  var bits = configBits(n, choices);
  for (i = 0; i < BIT.count; i++) if (bits[i]) p.push({ t: 'rect', x: BIT.x0 + BIT.pitch * i - BIT.size / 2, y: BIT.y - BIT.size / 2, w: BIT.size, h: BIT.size, fill: '#000' });

  p.push({ t: 'text', x: 18, y: 25.5, s: 'CEVAP KÂĞIDI', size: 4.6, weight: 700, color: '#000' });
  if (title) p.push({ t: 'text', x: 62, y: 25.5, s: title, size: 3.4, weight: 400, color: '#222' });
  p.push({ t: 'text', x: 116, y: 25.5, s: n + ' soru · ' + choices + ' şık', size: 2.8, weight: 400, color: '#555', anchor: 'end' });

  p.push({ t: 'rect', x: NAME.x, y: NAME.y, w: NAME.w, h: NAME.h, stroke: '#000', sw: 0.3 });
  p.push({ t: 'text', x: NAME.x + 1.5, y: NAME.y + 3.2, s: 'AD SOYAD', size: 2.1, weight: 700, color: '#666' });
  p.push({ t: 'rect', x: 18, y: 47, w: 46, h: 12, stroke: '#000', sw: 0.3 });
  p.push({ t: 'text', x: 19.5, y: 50.2, s: 'SINIF / ŞUBE', size: 2.1, weight: 700, color: '#666' });
  p.push({ t: 'rect', x: 68, y: 47, w: 48, h: 12, stroke: '#000', sw: 0.3 });
  p.push({ t: 'text', x: 69.5, y: 50.2, s: 'DERS / SINAV', size: 2.1, weight: 700, color: '#666' });
  var tips = ['Yalnızca yumuşak kurşun kalem kullanın.', 'Yuvarlağın içini taşırmadan, tamamen doldurun.',
    'Değiştirdiğiniz cevabı iz kalmayacak şekilde silin.', 'Köşelerdeki siyah kareleri karalamayın, kâğıdı katlamayın.'];
  for (i = 0; i < tips.length; i++) p.push({ t: 'text', x: 18, y: 66.5 + i * 4.4, s: '•  ' + tips[i], size: 2.5, weight: 400, color: '#333' });

  if (opts && opts.booklet) {
    var nb = opts.booklet === 4 ? 4 : 2, BG = bookGeom(nb), span = BG.dx * (nb - 1);
    p.push({ t: 'text', x: BG.x0 + span / 2, y: 25.5, s: 'KİTAPÇIK', size: 2.4, weight: 700, color: '#000', anchor: 'middle' });
    p.push({ t: 'rect', x: BG.x0 - 4.5, y: 28.5, w: span + 9, h: 9, stroke: '#000', sw: 0.3 });
    for (k = 0; k < nb; k++) {
      var kb = bookletBubble(k, nb);
      p.push({ t: 'circle', cx: kb[0], cy: kb[1], r: BG.r, stroke: '#000', sw: 0.22 });
      p.push({ t: 'text', x: kb[0], y: kb[1] + 0.95, s: BOOKS[k], size: nb === 4 ? 2.4 : 2.6, weight: 400, color: '#a6a6a6', anchor: 'middle' });
    }
  }
  p.push({ t: 'text', x: NO.x0 + NO.dx * 2.5, y: 25.5, s: 'ÖĞRENCİ NUMARASI', size: 2.4, weight: 700, color: '#000', anchor: 'middle' });
  for (c = 0; c < NO.cols; c++) {
    p.push({ t: 'rect', x: NO.x0 + NO.dx * c - 2.6, y: 29, w: 5.2, h: 7, stroke: '#000', sw: 0.3 });
    for (d = 0; d < 10; d++) {
      var db = digitBubble(c, d);
      p.push({ t: 'circle', cx: db[0], cy: db[1], r: NO.r, stroke: '#000', sw: 0.22 });
      p.push({ t: 'text', x: db[0], y: db[1] + 0.85, s: String(d), size: 2.3, weight: 400, color: '#a6a6a6', anchor: 'middle' });
    }
  }
  p.push({ t: 'rect', x: 18, y: 88, w: 174, h: 0.35, fill: '#000' });
  var G = geom(n);
  for (i = 0; i < n; i++) {
    var b0 = bubble(i, 0, n);
    p.push({ t: 'text', x: b0[0] - 4.2, y: b0[1] + G.num * 0.37, s: String(i + 1), size: G.num, weight: 700, color: '#000', anchor: 'end' });
    for (k = 0; k < choices; k++) {
      var bb = bubble(i, k, n);
      p.push({ t: 'circle', cx: bb[0], cy: bb[1], r: G.r, stroke: '#000', sw: 0.22 });
      p.push({ t: 'text', x: bb[0], y: bb[1] + G.let * 0.365, s: LET[k], size: G.let, weight: 400, color: '#a6a6a6', anchor: 'middle' });
    }
  }
  // öğrenciye özel form: ad, sınıf ve sınav adı basılır, öğrenci numarası yuvarlaklara kodlanır
  var st = opts && opts.student;
  if (st) {
    if (st.name) p.push({ t: 'text', x: NAME.x + 3, y: NAME.y + 9.3, s: String(st.name).slice(0, 34), size: 4.6, weight: 700, color: '#000' });
    if (st.cls) p.push({ t: 'text', x: 21, y: 56.3, s: String(st.cls).slice(0, 14), size: 3.8, weight: 700, color: '#000' });
    if (st.exam) p.push({ t: 'text', x: 70.5, y: 56.3, s: String(st.exam).slice(0, 22), size: 3.0, weight: 400, color: '#000' });
    var no = String(st.no || '').replace(/\D/g, '').slice(0, NO.cols);
    // karekod: form.js modülleri hesaplayıp st.qrm = { size, data } olarak verir
    if (st.qrm && st.qrm.size) {
      var cell = QRB.s / st.qrm.size;
      p.push({ t: 'text', x: QRB.x + QRB.s / 2, y: QRB.y - 1.3, s: 'KAREKOD · karalamayın', size: 2.0, weight: 700, color: '#666', anchor: 'middle' });
      for (var qr = 0; qr < st.qrm.size; qr++) for (var qc = 0; qc < st.qrm.size; qc++) {
        if (st.qrm.data[qr * st.qrm.size + qc]) p.push({ t: 'rect', x: QRB.x + qc * cell, y: QRB.y + qr * cell, w: cell + 0.02, h: cell + 0.02, fill: '#000' });
      }
    }
    for (c = 0; c < no.length; c++) {
      var nb = digitBubble(c, +no[c]);
      p.push({ t: 'text', x: NO.x0 + NO.dx * c, y: 34.4, s: no[c], size: 3.6, weight: 700, color: '#000', anchor: 'middle' });
      p.push({ t: 'circle', cx: nb[0], cy: nb[1], r: NO.r, fill: '#000' });
    }
  }
  p.push({ t: 'text', x: 20, y: 286.2, s: st ? 'Bu form ' + (st.name ? st.name + ' için' : 'öğrenciye özel') + ' basılmıştır; başka öğrenci kullanmamalıdır.' + (st.yer ? ' ' + st.yer : '') : 'Bu form düz A4 kâğıda basılır, fotokopiyle çoğaltılabilir.', size: 2.2, weight: 400, color: '#777' });
  return p;
}

/* ---------- karekod içeriği ---------- */
/* Sınavın kısa kodu: ad + tarihten türetilir (FNV-1a, 6 hane). Form sınav kaydedilmeden de basılabilsin diye kimliğe bağlı değil. */
function examCode(name, date) {
  var str = String(name || '').trim().toLocaleLowerCase('tr-TR') + '|' + String(date || ''), h = 0x811c9dc5;
  for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return ('00000' + h.toString(36)).slice(-6);
}
function qrText(o) { return [QR_TAG, o.exam || '', String(o.no || '').replace(/\D/g, '').slice(0, NO.cols), o.booklet || ''].join('|'); }
/* Okunan karekod metnini çözer; bizim formumuza ait değilse null. */
function parseQr(t) {
  var p = String(t || '').split('|');
  if (p[0] !== QR_TAG || p.length < 3 || !/^\d*$/.test(p[2])) return null;
  return { exam: p[1], no: p[2], booklet: BOOKS.indexOf(p[3]) >= 0 && p[3] ? p[3] : '' };
}

/* ---------- görüntü işleme ---------- */
function otsu(g) {
  var hist = new Float64Array(256), i, n = g.length;
  for (i = 0; i < n; i++) hist[g[i]]++;
  var sum = 0; for (i = 0; i < 256; i++) sum += i * hist[i];
  var sumB = 0, wB = 0, best = 0, thr = 128;
  for (i = 0; i < 256; i++) {
    wB += hist[i]; if (!wB) continue;
    var wF = n - wB; if (!wF) break;
    sumB += i * hist[i];
    var mB = sumB / wB, mF = (sum - sumB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
    if (v > best) { best = v; thr = i; }
  }
  return thr;
}
function downscale(g, w, h, f) {
  if (f <= 1) return { g: g, w: w, h: h };
  var sw = Math.floor(w / f), sh = Math.floor(h / f), o = new Uint8Array(sw * sh), x, y, i, j;
  for (y = 0; y < sh; y++) for (x = 0; x < sw; x++) {
    var s = 0;
    for (j = 0; j < f; j++) { var r = (y * f + j) * w + x * f; for (i = 0; i < f; i++) s += g[r + i]; }
    o[y * sw + x] = s / (f * f);
  }
  return { g: o, w: sw, h: sh };
}
/* minF: en küçük işaretin görüntünün uzun kenarına oranı. Kâğıt kareyi doldurmuyorsa (kamera, kenarlı tarama) küçük değerle yeniden denenir. */
function blobs(g, w, h, thr, minF) {
  var seen = new Uint8Array(w * h), stack = new Int32Array(w * h), out = [], L = Math.max(w, h);
  var minA = Math.pow((minF || 0.012) * L, 2), maxA = Math.pow(0.05 * L, 2);
  for (var s0 = 0; s0 < w * h; s0++) {
    if (seen[s0] || g[s0] >= thr) continue;
    var sp = 0, a = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
    stack[sp++] = s0; seen[s0] = 1;
    while (sp) {
      var p = stack[--sp], x = p % w, y = (p - x) / w;
      a++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && !seen[p - 1] && g[p - 1] < thr) { seen[p - 1] = 1; stack[sp++] = p - 1; }
      if (x < w - 1 && !seen[p + 1] && g[p + 1] < thr) { seen[p + 1] = 1; stack[sp++] = p + 1; }
      if (y > 0 && !seen[p - w] && g[p - w] < thr) { seen[p - w] = 1; stack[sp++] = p - w; }
      if (y < h - 1 && !seen[p + w] && g[p + w] < thr) { seen[p + w] = 1; stack[sp++] = p + w; }
    }
    if (a < minA || a > maxA) continue;
    var bw = x1 - x0 + 1, bh = y1 - y0 + 1, asp = bw / bh;
    if (asp < 0.6 || asp > 1.67 || a / (bw * bh) < 0.6) continue;
    var mx = sx / a, my = sy / a, vx = sxx / a - mx * mx, vy = syy / a - my * my, vxy = sxy / a - mx * my;
    var tr = (vx + vy) / 2, dt = Math.sqrt(Math.max(0, tr * tr - (vx * vy - vxy * vxy)));
    var l1 = tr + dt, l2 = tr - dt; if (l2 <= 0) continue;
    var sol = a / (12 * Math.sqrt(l1 * l2));
    if (l1 / l2 > 1.6 || sol < 0.8 || sol > 1.2) continue;
    out.push({ x: mx, y: my, a: a, bw: bw, bh: bh });
  }
  return out;
}
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function pickQuad(c, w, h) {
  c.sort(function (p, q) { return q.a - p.a; });
  c = c.slice(0, 14);
  if (c.length < 4) return null;
  var corners = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }], near = [], i;
  for (i = 0; i < 4; i++) near.push(c.slice().sort(function (p, q) { return dist(p, corners[i]) - dist(q, corners[i]); }).slice(0, 3));
  var best = null, bs = 1e9, R = 273 / 186;
  near[0].forEach(function (a) { near[1].forEach(function (b) { near[2].forEach(function (d) { near[3].forEach(function (e) {
    if (a === b || a === d || a === e || b === d || b === e || d === e) return;
    var t = dist(a, b), r = dist(b, d), bo = dist(d, e), l = dist(e, a), d1 = dist(a, d), d2 = dist(b, e);
    var e1 = Math.abs(t / bo - 1), e2 = Math.abs(r / l - 1), e3 = Math.abs(d1 / d2 - 1);
    var lo = Math.min(t + bo, r + l), hi = Math.max(t + bo, r + l), e4 = Math.abs(hi / lo / R - 1);
    var am = Math.max(a.a, b.a, d.a, e.a) / Math.min(a.a, b.a, d.a, e.a);
    if ((b.x - a.x) * (d.y - b.y) - (b.y - a.y) * (d.x - b.x) <= 0) return; // ayna görüntüsü sıralamayı ele
    if (e1 > 0.1 || e2 > 0.1 || e3 > 0.1 || e4 > 0.1 || am > 2.2) return;
    var sc = e1 + e2 + e3 + e4 - 0.0001 * (t + r) / Math.max(w, h);
    if (sc < bs) { bs = sc; best = [a, b, d, e]; }
  }); }); }); });
  return best;
}
function refine(g, w, h, thr, m, f) {
  var cx = Math.round(m.x * f + (f - 1) / 2), cy = Math.round(m.y * f + (f - 1) / 2), rad = Math.ceil(Math.max(m.bw, m.bh) * f * 0.9);
  var x0 = Math.max(0, cx - rad), x1 = Math.min(w - 1, cx + rad), y0 = Math.max(0, cy - rad), y1 = Math.min(h - 1, cy + rad);
  if (g[cy * w + cx] >= thr) return { x: cx, y: cy };
  var ww = x1 - x0 + 1, hh = y1 - y0 + 1, seen = new Uint8Array(ww * hh), st = [cx, cy], a = 0, sx = 0, sy = 0;
  seen[(cy - y0) * ww + (cx - x0)] = 1;
  while (st.length) {
    var y = st.pop(), x = st.pop(); a++; sx += x; sy += y;
    var nb = [x - 1, y, x + 1, y, x, y - 1, x, y + 1];
    for (var i = 0; i < 8; i += 2) {
      var nx = nb[i], ny = nb[i + 1];
      if (nx < x0 || nx > x1 || ny < y0 || ny > y1) continue;
      var q = (ny - y0) * ww + (nx - x0);
      if (seen[q] || g[ny * w + nx] >= thr) continue;
      seen[q] = 1; st.push(nx, ny);
    }
  }
  return { x: sx / a, y: sy / a };
}
function homography(src, dst) {
  var A = [], i, j, k;
  for (i = 0; i < 4; i++) {
    var x = src[i][0], y = src[i][1], u = dst[i].x, v = dst[i].y;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (i = 0; i < 8; i++) {
    var mr = i;
    for (j = i + 1; j < 8; j++) if (Math.abs(A[j][i]) > Math.abs(A[mr][i])) mr = j;
    var tmp = A[i]; A[i] = A[mr]; A[mr] = tmp;
    if (Math.abs(A[i][i]) < 1e-12) return null;
    for (j = i + 1; j < 8; j++) { var fct = A[j][i] / A[i][i]; for (k = i; k < 9; k++) A[j][k] -= fct * A[i][k]; }
  }
  var hh = new Array(9); hh[8] = 1;
  for (i = 7; i >= 0; i--) { var s = A[i][8]; for (j = i + 1; j < 8; j++) s -= A[i][j] * hh[j]; hh[i] = s / A[i][i]; }
  return hh;
}
function project(H, x, y) { var d = H[6] * x + H[7] * y + 1; return [(H[0] * x + H[1] * y + H[2]) / d, (H[3] * x + H[4] * y + H[5]) / d]; }

function Sampler(g, w, h, H) {
  // project() ile aynı hesap; milyonlarca kez çağrıldığı için dizi oluşturmadan yazılmıştır
  var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], u = H[6], v = H[7];
  function px(x, y) {
    var z = u * x + v * y + 1, ix = Math.round((a * x + b * y + c) / z), iy = Math.round((d * x + e * y + f) / z);
    return (ix < 0 || iy < 0 || ix >= w || iy >= h) ? 255 : g[iy * w + ix];
  }
  return {
    px: px,
    disc: function (cx, cy, r) {
      var s = 0, n = 0, st = 0.3;
      for (var dy = -r; dy <= r; dy += st) for (var dx = -r; dx <= r; dx += st) if (dx * dx + dy * dy <= r * r) { s += px(cx + dx, cy + dy); n++; }
      return s / n;
    },
    rect: function (x, y, rw, rh) {
      var s = 0, n = 0, st = 0.4;
      for (var yy = y; yy <= y + rh; yy += st) for (var xx = x; xx <= x + rw; xx += st) { s += px(xx, yy); n++; }
      return s / n;
    }
  };
}

function findMarkers(g, w, h) {
  var f = Math.max(1, Math.ceil(Math.max(w, h) / 1100)), sm = downscale(g, w, h, f), o = otsu(sm.g);
  var tries = [o, Math.round(o * 0.8), 128, 96, 160];
  // önce taramaya göre (kâğıt kareyi doldurur), sonra kâğıdın karenin küçük bir bölümünü kapladığı görüntüye göre
  for (var pass = 0; pass < 2; pass++) {
    for (var i = 0; i < tries.length; i++) {
      var q = pickQuad(blobs(sm.g, sm.w, sm.h, tries[i], pass ? 0.0055 : 0.012), sm.w, sm.h);
      if (q) return q.map(function (m) { return refine(g, w, h, tries[i], m, f); });
    }
  }
  return null;
}

/* ---------- okuma doğruluğu yardımcıları ---------- */
/*
 * Bölge bölge ince hizalama: her sütunun beşer soruluk grubunda basılı yuvarlak çemberlerinin en koyu göründüğü
 * küçük kaymayı (en çok ±1,5 mm) arar. Kıvrık, dalgalı ya da tarayıcıda esneyen kâğıtta yuvarlak merkezleri
 * köşelerden hesaplanan yerden kayar; bu kayma ölçülür. Döner: her soru için [dx, dy] (mm).
 */
var ALIGN_MAX = 1.5;
function alignBlocks(S, n, choices, dk) {
  var G = geom(n), groups = {}, out = [], q, ang = [], j;
  for (j = 0; j < 16; j++) ang.push([Math.cos(j * Math.PI / 8), Math.sin(j * Math.PI / 8)]);
  for (q = 0; q < n; q++) { var gk = Math.floor(q / G.perCol) + ':' + Math.floor((q % G.perCol) / 5); (groups[gk] = groups[gk] || []).push(q); }
  function ringScore(list, dx, dy) {
    var s = 0, m = 0;
    for (var a = 0; a < list.length; a++) for (var k = 0; k < choices; k++) {
      var b = bubble(list[a], k, n), cx = b[0] + dx, cy = b[1] + dy;
      for (var t = 0; t < 16; t++) {
        s += dk(S.px(cx + ang[t][0] * G.r, cy + ang[t][1] * G.r));
        m += dk(S.px(cx + ang[t][0] * (G.r + 0.75), cy + ang[t][1] * (G.r + 0.75)));
      }
    }
    return (s - m) / (list.length * choices * 16);
  }
  for (var key in groups) {
    var list = groups[key], bx = 0, by = 0, bs = ringScore(list, 0, 0), s0 = bs, dx, dy, v;
    for (dy = -ALIGN_MAX; dy <= ALIGN_MAX + 1e-9; dy += 0.5) for (dx = -ALIGN_MAX; dx <= ALIGN_MAX + 1e-9; dx += 0.5) {
      if (!dx && !dy) continue; v = ringScore(list, dx, dy); if (v > bs) { bs = v; bx = dx; by = dy; }
    }
    var cx0 = bx, cy0 = by;
    for (dy = -0.25; dy <= 0.25 + 1e-9; dy += 0.125) for (dx = -0.25; dx <= 0.25 + 1e-9; dx += 0.125) {
      if (!dx && !dy) continue; v = ringScore(list, cx0 + dx, cy0 + dy); if (v > bs) { bs = v; bx = cx0 + dx; by = cy0 + dy; }
    }
    // kazanç küçükse (temiz tarama, gürültü) kaydırılmaz
    if (bs - s0 < 0.02 || bs < 0.05) { bx = 0; by = 0; }
    for (j = 0; j < list.length; j++) out[list[j]] = [Math.round(bx * 1000) / 1000, Math.round(by * 1000) / 1000];
  }
  return out;
}
/* Soru satırının çevresindeki kâğıt beyazı (yerel ışık). */
function rowWhite(S, q, n, choices, o) {
  var G = geom(n), b0 = bubble(q, 0, n), b1 = bubble(q, choices - 1, n), v = [], x, y;
  for (y = b0[1] - G.dy * 0.45; y <= b0[1] + G.dy * 0.45; y += 0.7) for (x = b0[0] - G.dx * 0.5; x <= b1[0] + G.dx * 0.5; x += 0.7) v.push(S.px(x + o[0], y + o[1]));
  v.sort(function (a, b) { return a - b; });
  return v[Math.floor(v.length * 0.85)];
}
/*
 * Kâğıda özgü işaret eşiği. Yuvarlakların koyuluğu iki kümeye ayrılır (Otsu): boş yuvarlaklar ve işaretliler.
 * Eşik, boşların ortalamasıyla işaretlilerin ortancası arasında, boşlara biraz yakın bir yere konur. Böylece
 * yumuşak ya da açık renk kalemle doldurulmuş kâğıtta eşik aşağı, koyu işaretlerde yukarı kayar; normal kurşun
 * kalemde FILL'e yakın kalır. İki küme belirgin değilse (neredeyse boş kâğıt, çok az işaret) sabit FILL kullanılır.
 */
function sheetThreshold(all, base) {
  var n = all.length, i, lo = 0, hi = 0.9, B = 90, hist = new Float64Array(B), tot = 0, sum = 0;
  for (i = 0; i < n; i++) { var v = all[i] - base, bi = Math.max(0, Math.min(B - 1, Math.floor((v - lo) / (hi - lo) * B))); hist[bi]++; tot++; sum += bi; }
  var wB = 0, sB = 0, bestV = 0, cut = -1;
  for (i = 0; i < B; i++) {
    wB += hist[i]; if (!wB) continue; var wF = tot - wB; if (!wF) break;
    sB += i * hist[i]; var d = sB / wB - (sum - sB) / wF, bv = wB * wF * d * d;
    if (bv > bestV) { bestV = bv; cut = i; }
  }
  if (cut < 0) return FILL;
  var cv = lo + (cut + 1) / B * (hi - lo), em = [], mk = [];
  for (i = 0; i < n; i++) { var x = all[i] - base; if (x < cv) em.push(x); else mk.push(x); }
  if (mk.length < 3 || mk.length > n * 0.6) return FILL;
  mk.sort(function (p, q) { return p - q; });
  var mE = em.reduce(function (s, x) { return s + x; }, 0) / (em.length || 1), mM = mk[Math.floor(mk.length / 2)];
  if (mM - mE < 0.18) return FILL;
  return Math.max(0.15, Math.min(0.42, mE + 0.45 * (mM - mE)));
}
/*
 * Kâğıdın en küçük anlamlı koyuluğu: boş yuvarlakların kendi dalgalanmasının (gürültü, kâğıt dokusu) belirgin üstünde
 * kalan değer. rows: soru × şık koyulukları. Taban her şık için ayrı alınır, çünkü basılı harflerin koyuluğu farklıdır.
 * Dalgalanma tabanın altında kalan yarıdan ölçülür; işaretler bu yarıyı etkilemez. Döner: { base: [şık], lim }.
 */
var FAINT = 0.03;
/*
 * Boş yuvarlakların koyuluğu, şık başına. Öğrencilerin yarısından çoğu aynı şıkkı işaretlediyse (kısa test, "hepsi A")
 * şık sütununun ortancası işaretin kendisidir; taban ondan alınırsa işaretler silinip boş okunur. Bu yüzden sütun tabanı
 * bütün alanın boş düzeyiyle sınanır. Her soruda çoğu yuvarlağı karalanmış kâğıtta da en açık yuvarlaklar esas alınır.
 */
function emptyLevels(rows, choices, tol) {
  tol = tol || 0.1; // basılı harflerin koyuluk farkı için pay (yayınevi formlarında büyük, kendi formumuzda küçük)
  var up = function (a, b) { return a - b; }, all = [], out = [], k;
  rows.forEach(function (r) { for (var j = 0; j < choices; j++) all.push(r[j]); });
  if (!all.length) return out;
  all.sort(up);
  var g = all[Math.floor(all.length * (1 - 1 / choices) / 2)], low = all[Math.floor(all.length * 0.1)];
  if (g > low + 0.25) g = low; // yuvarlakların çoğu dolu
  if (g > 0.5) g = 0.1; // hepsi dolu
  for (k = 0; k < choices; k++) {
    if (rows.length < 8) { out.push(g); continue; }
    var col = rows.map(function (r) { return r[k]; }).sort(up), b = col[Math.floor(col.length * 0.4)];
    if (b > g + tol) { col = col.filter(function (v) { return v <= g + tol; }); b = col.length > 4 ? col[Math.floor(col.length / 2)] : g; }
    out.push(b);
  }
  return out;
}
function faintLimit(rows, choices, tol) {
  var base = emptyLevels(rows, choices, tol), dev = [];
  rows.forEach(function (r) {
    var top = r.indexOf(Math.max.apply(null, r)); // satırın en koyusu işaret olabilir, dalgalanmaya katılmaz
    for (var k = 0; k < choices; k++) if (k !== top) dev.push(Math.abs(r[k] - base[k]));
  });
  dev.sort(function (a, b) { return a - b; });
  return { base: base, lim: Math.max(FAINT, 3 * (dev[Math.floor(dev.length * 0.68)] || 0)) };
}
/*
 * Yuvarlak koyuluklarından cevap kararı; bütün okuyucular (kendi formumuz, yayınevi, izli form, yoklama) aynı kuralı kullanır.
 * vals: soru × şık koyulukları (0–1). opts.genis: aynı yuvarlakların kenarıyla birlikte koyulukları; ortayı ıskalayan ya da
 * yarım kalan işaretin izi boş sayılmadan önce burada da aranır. opts.base: şık başına boş düzeyi (verilmezse ölçülür), opts.tol: emptyLevels payı.
 * opts.kuskulu: yeri kesin olmayan satırlar (alignMarks).
 * Döner: { answers: [{ pick, st, sc, g, why? }], gain, fl, esik }.
 */
function gradeRows(vals, choices, opts) {
  opts = opts || {};
  var base = opts.base || emptyLevels(vals, choices, opts.tol), all = [];
  vals.forEach(function (r) { for (var j = 0; j < choices; j++) all.push(r[j] - base[j]); });
  // eşik FILL'e oturacak biçimde ölçeklenir; kararlar ve ekrandaki renkler her kâğıtta aynı sınırları kullanır
  var thr = sheetThreshold(all, 0), gain = FILL / thr, fl = faintLimit(vals, choices, opts.tol), wide = opts.genis && opts.genis.length >= 8 ? opts.genis : null, wl = wide && faintLimit(wide, choices, opts.tol);
  function trace(row, lim) { // boşların dalgalanmasını aşan iz: [şık] ya da belirsizse [-1]; iz yoksa null
    var fs = row.map(function (v, j) { return v - lim.base[j]; }), fo = fs.map(function (s, j) { return j; }).sort(function (a, b) { return fs[b] - fs[a]; });
    if (fs[fo[0]] < lim.lim) return null;
    return [choices > 1 && fs[fo[1]] >= lim.lim && fs[fo[1]] >= 0.5 * fs[fo[0]] ? -1 : fo[0]];
  }
  var answers = vals.map(function (row, ri) {
    var sc = row.map(function (v, j) { return (v - base[j]) * gain; }), ord = sc.map(function (s, j) { return j; }).sort(function (a, b) { return sc[b] - sc[a]; });
    var top = sc[ord[0]], sec = choices > 1 ? sc[ord[1]] : -1, F = 0, M = 0, pick = -1, st = 'bos', why = '';
    sc.forEach(function (s) { if (s >= FILL) F++; if (s >= MAYBE) M++; });
    // iki işaretten biri belirgin biçimde açıksa çoğunlukla yarım silinmiş eski cevaptır: kâğıt çift sayılmaz, kontrole düşer
    if (F >= 2) { if (sec >= 0.62 * top) { pick = -2; st = 'cift'; } else { pick = ord[0]; st = 'supheli'; why = 'silinti'; } }
    else if (F === 1) { pick = ord[0]; st = (sec >= MAYBE && sec >= 0.4 * top) ? 'supheli' : 'ok'; if (st === 'supheli') why = 'silinti'; }
    else if (M === 1) { pick = ord[0]; st = 'supheli'; why = 'soluk'; }
    else if (M >= 2) { pick = -1; st = 'supheli'; why = 'soluk'; }
    else {
      // eşiklerin altında ama kâğıdın gürültüsünün belirgin üstünde bir iz: sessizce boş sayılmaz, kontrole düşer
      var iz = trace(row, fl) || (wide && trace(wide[ri], wl));
      if (iz) { pick = iz[0]; st = 'supheli'; why = 'soluk'; }
    }
    var a = { pick: pick, st: st, sc: sc.map(function (s) { return Math.round(s * 100) / 100; }), g: confidence(st, top, sec) };
    if (why) a.why = why;
    // basılı çember yerinde yok: satır bir şık yana kaymış okunuyor olabilir
    var yok = wide && wide[ri].some(function (v, j) { return wl.base[j] > 0.1 && v < 0.45 * wl.base[j]; });
    if (yok || (opts.kuskulu && opts.kuskulu[ri] === 2) ? st !== 'supheli' : opts.kuskulu && opts.kuskulu[ri] && (st === 'ok' || st === 'cift')) { a.st = 'supheli'; a.why = 'kayma'; a.g = 0; }
    return a;
  });
  return { answers: answers, gain: gain, fl: fl, esik: Math.round(thr * 100) / 100 };
}
/*
 * İşaretlerden ince hizalama: yuvarlak çemberi taramada görünmeyen (renkli baskı) formlarda da çalışır. Her yuvarlağın
 * çevresindeki koyuluğun ağırlık merkezi, komşu satırların (±4) ağırlıklı ortancasıyla bir kaymaya çevrilir. Kâğıt
 * kıvrık, buruşuk ya da tarayıcıda kaymışsa merkezler buna göre düzeltilir. at(x, y): koyuluk 0–1, rows: satır × şık
 * merkezleri (at ile aynı birimde), pitch: en yakın iki yuvarlağın aralığı. Döner: satır başına [dx, dy, kuskulu].
 * kuskulu: true: kayma yarım aralığa yaklaşıyor ya da komşu satırda sıçrıyor; işaret yan şıkka ait olabilir, satır kontrole düşmeli.
 * r (basılı çemberin yarıçapı) verilirse kenardaki yuvarlakların çemberi de aranır: hizalama tam bir şık yana oturduysa
 * kenar sütunda çember yoktur. O zaman kuskulu 2 olur; satırdaki boşluk da kesin değildir.
 * seed: satır başına beklenen kayma (komşu alandan bilinen kıvrım); arama buradan başlar, kuşku buna göre ölçülür. known: r tahmin değil, aynı kâğıtta ölçülmüş.
 */
function alignMarks(at, rows, pitch, r, seed, known) {
  seed = seed || rows.map(function () { return [0, 0]; });
  var off = seed.map(function (s) { return [s[0], s[1]]; }), win = pitch * 0.5, st = win / 6, max = pitch * 0.42, it, i, k;
  function wmed(v) {
    v.sort(function (a, b) { return a[0] - b[0]; });
    var t = 0, c = 0, j; for (j = 0; j < v.length; j++) t += v[j][1];
    for (j = 0; j < v.length; j++) { c += v[j][1]; if (c >= t / 2) return v[j][0]; }
    return 0;
  }
  // pencere içindeki örnek noktaları her yuvarlakta aynıdır
  var ox = [], oy = [], dx, dy;
  for (dy = -win; dy <= win + 1e-9; dy += st) for (dx = -win; dx <= win + 1e-9; dx += st) if (dx * dx + dy * dy <= win * win) { ox.push(dx); oy.push(dy); }
  var m = ox.length, val = new Float64Array(m), sorted = new Float64Array(m);
  for (it = 0; it < 4; it++) {
    var obs = rows.map(function (row, ri) {
      return row.map(function (c) {
        var s = 0, sx = 0, sy = 0, j, d, x = c[0] + off[ri][0], y = c[1] + off[ri][1];
        for (j = 0; j < m; j++) val[j] = at(x + ox[j], y + oy[j]);
        sorted.set(val); sorted.sort();
        var bg = sorted[Math.floor(m * 0.2)] + 0.05; // yuvarlağın dışındaki kâğıt
        for (j = 0; j < m; j++) { d = val[j] - bg; if (d > 0) { s += d; sx += d * ox[j]; sy += d * oy[j]; } }
        return s / m > 0.04 ? [sx / s, sy / s, s / m] : null;
      });
    });
    var next = off.map(function (o, ri) {
      var vx = [], vy = [];
      for (i = Math.max(0, ri - 4); i <= Math.min(rows.length - 1, ri + 4); i++) for (k = 0; k < rows[i].length; k++) {
        var b = obs[i][k]; if (!b) continue; var w = b[2] / (1 + Math.abs(i - ri) / 3); vx.push([b[0] + off[i][0], w]); vy.push([b[1] + off[i][1], w]);
      }
      var s = seed[ri];
      if (vx.length < 4) return [s[0], s[1]];
      return [Math.max(s[0] - max, Math.min(s[0] + max, wmed(vx))), Math.max(s[1] - max, Math.min(s[1] + max, wmed(vy)))];
    });
    off = next;
  }
  // basılı çemberler taramada görünüyorsa son sözü onlar söyler: öğrenci yuvarlağın kenarına da işaret koymuş olabilir
  var iz = r && trackRings(at, rows, pitch, r, seed, off, known); if (iz) return iz;
  return off.map(function (o, ri) {
    var p = off[ri - 1] || o, q = off[ri + 1] || o, j = Math.max(Math.hypot(o[0] - p[0], o[1] - p[1]), Math.hypot(o[0] - q[0], o[1] - q[1]));
    return [o[0], o[1], Math.hypot(o[0] - seed[ri][0], o[1] - seed[ri][1]) > pitch * 0.36 || j > pitch * 0.25];
  });
}
/* Kararın güveni (0–1): eşiklere ne kadar uzak olduğu. Kontrol kuyruğunu sıralamak ve raporlamak için. */
function confidence(st, top, sec) {
  if (st === 'supheli') return 0;
  var c = st === 'bos' ? (MAYBE - top) / MAYBE : st === 'cift' ? (sec - FILL) / FILL + 0.5 : Math.min((top - FILL) / FILL, (MAYBE - Math.max(0, sec)) / MAYBE);
  return Math.round(Math.max(0, Math.min(1, c)) * 100) / 100;
}
/*
 * Numara sütunundan tek rakam. sc: 10 yuvarlağın tabana göre koyuluğu; soft: soluk işaret denetiminde kullanılacak
 * değerler (verilmezse sc). Emin olunamayan sütun '?' olur: sessizce boş sayılırsa numara kısalır ve kâğıt başka
 * bir öğrenciye yazılabilir. Boş sütun ' '.
 */
function digitOf(sc, soft) {
  var o = sc.map(function (s, j) { return j; }).sort(function (a, b) { return sc[b] - sc[a]; }), top = sc[o[0]], sec = sc[o[1]];
  if (top >= FILL) return sec >= FILL || (sec >= MAYBE && sec >= 0.5 * top) ? '?' : String(o[0]);
  var f = (soft || sc).slice().sort(function (a, b) { return b - a; });
  return f[0] >= MAYBE && f[1] < 0.6 * f[0] ? '?' : ' ';
}
/* Kâğıdın kaydığı yerde rakam da boşluk da kesin değildir. bad: rakam satırı başına alignMarks kuşkusu. */
function sureDigit(d, bad) { return d === ' ' ? (bad.some(Boolean) ? '?' : d) : bad[+d] ? '?' : d; }
/*
 * Boş okunan numara sütununda çemberin kenarında kalmış işaret: sütun boş sayılırsa numara kısalır ve kâğıt başka öğrenciye
 * yazılabilir. wide: hane × rakam, yuvarlağın kenarıyla birlikte koyuluğu. Her rakam öteki hanelerdeki baskısıyla
 * karşılaştırılır. Döner: hane başına iz var mı.
 */
function edgeTraces(wide) {
  if (wide.length < 3) return wide.map(function () { return false; });
  var base = wide[0].map(function (_, d) { return rankOf(wide.map(function (v) { return v[d]; }), 0.4); }), dev = [];
  var top = wide.map(function (v) { var e = v.map(function (x, d) { return x - base[d]; }), t = Math.max.apply(null, e); e.forEach(function (x) { if (x !== t) dev.push(Math.abs(x)); }); return t; });
  var lim = Math.max(0.05, 4 * rankOf(dev, 0.68));
  return top.map(function (t) { return t > lim; });
}
/*
 * Okunan numaranın hemen ardındaki (ya da önündeki) boş hanede, uyarı vermeye yetmeyecek kadar zayıf bir iz varsa numaranın o
 * rakamla uzamış hâlini verir: çok soluk son hane sessizce düşerse kısa numara başka bir öğrencinin olabilir. Tek başına karar
 * değildir; ancak uzun numara listede kayıtlıysa kâğıt kontrole düşer (analiz.js kisaNo). wide: edgeTraces ile aynı, cols: haneler.
 */
function longerNos(wide, cols) {
  var no = joinDigits(cols), out = [];
  if (!no || wide.length < 3 || /\?/.test(no)) return out;
  var ilk = 0, son = cols.length - 1; while (cols[ilk] === ' ') ilk++; while (cols[son] === ' ') son--;
  [son + 1, ilk - 1].forEach(function (c) {
    if (c < 0 || c >= cols.length) return;
    // aynı rakamın öteki hanelerdeki boş hâli; öteki hanede işaretliyse o hane sayılmaz
    var e = wide[c].map(function (v, d) { var o = wide.filter(function (_, j) { return j !== c && cols[j] !== String(d); }).map(function (w) { return w[d]; }); return v - (o.length ? rankOf(o, 0.5) : v); });
    var s = e.map(function (_, d) { return d; }).sort(function (a, b) { return e[b] - e[a]; }), orta = rankOf(e, 0.5);
    if (e[s[0]] - orta > 0.012 && e[s[0]] - orta > 1.5 * (e[s[1]] - orta)) out.push(c > son ? no + s[0] : s[0] + no);
  });
  return out;
}
function rankOf(v, q) { return v.slice().sort(function (a, b) { return a - b; })[Math.floor((v.length - 1) * q)]; }
/* Sütunlardan öğrenci numarası: baştaki ve sondaki boş sütunlar atılır, arada kalan boş sütun '?' olur. */
function joinDigits(cols) { return cols.join('').trim().replace(/ /g, '?'); }
/*
 * Tarama 1 bit (siyah beyaz) mi? Gri tonlu taramada kalem işareti ara tonlardan oluşur; siyah beyaz taramada
 * işaretin pikselleri tam siyah ya da tam beyazdır ve açık işaretler tümden kaybolur. marks: [x, y] (mm), r: yarıçap.
 */
function isBilevel(S, marks, r) {
  var uc = 0, m = 0;
  for (var i = 0; i < marks.length; i++) for (var dy = -r; dy <= r; dy += r / 3) for (var dx = -r; dx <= r; dx += r / 3) {
    var v = S.px(marks[i][0] + dx, marks[i][1] + dy); m++; if (v <= 12 || v >= 243) uc++;
  }
  return marks.length >= 5 && uc / m > 0.5;
}
/* Şüpheli sorunun kısa açıklaması (kontrol ekranı için). */
function why(a) { return a.why === 'silinti' ? 'yarım silinmiş ikinci işaret' : a.why === 'soluk' ? 'soluk işaret' : a.why === 'kayma' ? 'kâğıt burada kaymış, işaret yan şıkka ait olabilir' : 'soluk ya da silinti'; }
/* Sayfa kalitesi zayıfsa kısa uyarı ('' iyi). Kayma: ince hizalamanın bulduğu en büyük kayma (mm); kontrast: siyah ile kâğıt farkı. */
function qualityNote(k) {
  if (!k) return '';
  var n = [];
  if (k.kontrast < 90) n.push('tarama soluk ya da çok koyu');
  if (k.sb) n.push('tarama siyah beyaz yapılmış, açık işaretler kaybolabilir; tarayıcıyı gri tona alın');
  if (k.kayma >= 1.2) n.push('kâğıt kıvrık, buruşuk ya da tarayıcıda kaymış');
  return n.length ? n.join(', ') + '; şüpheli soruları kontrol edin, gerekirse yeniden tarayın' : '';
}
/* Okunan kâğıtta q. sorunun k. şıkkının yeri: ince hizalama kayması eklenmiş merkez (mm). */
function placed(s, q, k) {
  var b = bubble(q, k, s.n), o = s.answers && s.answers[q] && s.answers[q].o;
  return o ? [b[0] + o[0], b[1] + o[1]] : b;
}

/*
 * Üst kenardaki form ayarı kareleri. Buruşuk kâğıtta kareler köşelerden hesaplanan yerden kayar ve ayar yanlış
 * okunabilir (5 şıklı form 4 şıklı sanılır). Değerler ikircikliyse çevrede (en çok ±2 mm) karelerin en net ayrıştığı
 * kayma aranır; ilk ve son kare her formda doludur.
 */
function readBits(S, dk) {
  function at(dx, dy) {
    var v = [], m = 1;
    for (var i = 0; i < BIT.count; i++) { v.push(dk(S.rect(BIT.x0 + BIT.pitch * i - 1.2 + dx, BIT.y - 1.2 + dy, 2.4, 2.4))); m = Math.min(m, Math.abs(v[i] - 0.5)); }
    return { v: v, m: v[0] > 0.5 && v[BIT.count - 1] > 0.5 ? m : -1 };
  }
  var best = at(0, 0);
  if (best.m < 0.3) for (var dy = -2; dy <= 2; dy += 0.5) for (var dx = -1.5; dx <= 1.5; dx += 0.5) { var t = at(dx, dy); if (t.m > best.m) best = t; }
  return best.v.map(function (x) { return x > 0.5 ? 1 : 0; });
}

/* Tek sayfayı okur. gray: Uint8Array (0 siyah, 255 beyaz). fallback: {n, choices} form ayarı okunamazsa kullanılır;
   fallback.books = 4 ise kitapçık türü dört kitapçıklı düzene göre okunur. */
function readPage(g, w, h, fallback) {
  var pts = findMarkers(g, w, h);
  if (!pts) return { ok: false, error: 'Köşe işaretleri bulunamadı. Kâğıdın dört köşesi de taramada görünmeli.' };
  var best = null, r, i, k, c, d;
  for (r = 0; r < 4; r++) {
    var dst = [pts[r % 4], pts[(r + 1) % 4], pts[(r + 2) % 4], pts[(r + 3) % 4]];
    if (dist(dst[0], dst[1]) > dist(dst[1], dst[2])) continue;
    var H = homography(MC, dst); if (!H) continue;
    var S = Sampler(g, w, h, H);
    var black = 0; for (i = 0; i < 4; i++) black += S.rect(MC[i][0] - 2, MC[i][1] - 2, 4, 4); black /= 4;
    var ws = [], x, y;
    for (y = 20; y <= 277; y += 6) for (x = 20; x <= 190; x += 6) ws.push(S.px(x, y));
    ws.sort(function (a, b) { return a - b; });
    var white = ws[Math.floor(ws.length * 0.9)];
    if (white - black < 40) continue;
    var o = (white - S.rect(ORI.x + 1, ORI.y + 1, ORI.w - 2, ORI.h - 2)) / (white - black);
    if (!best || o > best.o) best = { o: o, H: H, S: S, white: white, black: black, rot: r };
  }
  if (!best || best.o < 0.5) return { ok: false, error: 'Kâğıdın yönü anlaşılamadı. Bu araçla indirilen form mu tarandı?' };
  var S2 = best.S, span = best.white - best.black;
  function dk(v) { var t = (best.white - v) / span; return t < 0 ? 0 : t > 1 ? 1 : t; }

  var bits = readBits(S2, dk);
  var par = 0, n = 0; for (i = 1; i <= 7; i++) { n = n * 2 + bits[i]; par ^= bits[i]; } par ^= bits[8];
  var cfgOk = bits[0] === 1 && bits[10] === 1 && par === bits[9] && n >= 1 && n <= MAXQ;
  var choices = bits[8] ? 5 : 4;
  if (!cfgOk) { if (!fallback) return { ok: false, error: 'Form ayarı okunamadı.' }; n = fallback.n; choices = fallback.choices; }

  // Bölge bölge ince hizalama ve yerel ışık düzeltmesi (sayfa kıvrımı, gölge), sonra kâğıda göre uyarlanan eşik.
  var G = geom(n), off = alignBlocks(S2, n, choices, dk), vals = [], wide = [], all = [];
  for (i = 0; i < n; i++) {
    var o2 = off[i], wl = rowWhite(S2, i, n, choices, o2), row = [];
    for (k = 0; k < choices; k++) { var b = bubble(i, k, n), v = S2.disc(b[0] + o2[0], b[1] + o2[1], G.samp); row.push(dkLocal(v, wl)); all.push(row[k]); }
    vals.push(row); wide.push(row.map(function (_, k) { var b = bubble(i, k, n); return dkLocal(S2.disc(b[0] + o2[0], b[1] + o2[1], G.r * 1.15), wl); }));
  }
  function dkLocal(v, wl) {
    // gölgeli bölgede kâğıt da işaret de koyulaşır: değer yerel beyaza göre ölçeklenir
    var f = wl > best.black + 10 ? best.white / wl : 1, t = (best.white - v * f) / span;
    return t < 0 ? 0 : t > 1 ? 1 : t;
  }
  all.sort(function (a, b) { return a - b; });
  var base = all[Math.floor(all.length / 2)], dip = all[Math.floor(all.length * 0.1)];
  // her soruda şıkların çoğu karalanmışsa ortanca işaretin kendisidir: kâğıt sessizce "boş" okunmasın, sorular çift işaret olsun
  if (base > dip + 0.25) base = dip;
  if (base > 0.5) base = 0.1;
  var bases = []; for (k = 0; k < choices; k++) bases.push(base);
  var gr = gradeRows(vals, choices, { base: bases, tol: 0.05, genis: wide }), gain = gr.gain, fl = gr.fl, answers = gr.answers;
  for (i = 0; i < n; i++) if (off[i][0] || off[i][1]) answers[i].o = off[i];
  var sh = 0; for (i = 0; i < n; i++) sh = Math.max(sh, Math.hypot(off[i][0], off[i][1]));
  var mk = [];
  for (i = 0; i < n; i++) if (answers[i].pick >= 0 && answers[i].st === 'ok') { var mb = bubble(i, answers[i].pick, n); mk.push([mb[0] + off[i][0], mb[1] + off[i][1]]); }
  var sb = span >= 250 && isBilevel(S2, mk, G.samp * 0.7);
  var noCols = [], dvs = [], genisNo = [];
  for (c = 0; c < NO.cols; c++) {
    var dv = [];
    for (d = 0; d < 10; d++) { var q = digitBubble(c, d); dv.push(dk(S2.disc(q[0], q[1], 1.25))); }
    dvs.push(dv); genisNo.push(dv.map(function (_, d) { var q = digitBubble(c, d); return dk(S2.disc(q[0], q[1], NO.r * 1.15)); }));
  }
  // basılı rakamların koyuluğu birbirinden farklıdır (8 ile 1); soluk iz aranırken her rakam kendi baskısıyla karşılaştırılır
  var baski = []; for (d = 0; d < 10; d++) baski.push(dvs.map(function (v) { return v[d]; }).sort(function (x, y) { return x - y; })[Math.floor((NO.cols - 1) / 2)]);
  var yumusak = Math.max(gain, MAYBE / (1.3 * Math.max(fl.lim, 0.045)));
  dvs.forEach(function (dv) {
    var bs = dv.slice().sort(function (x, y) { return x - y; })[4];
    noCols.push(digitOf(dv.map(function (v) { return (v - bs) * gain; }), dv.map(function (v, d) { return (v - Math.max(bs, Math.min(baski[d], bs + 0.15))) * yumusak; })));
  });
  edgeTraces(genisNo).forEach(function (iz, c) { if (iz && noCols[c] === ' ') noCols[c] = '?'; });
  // kitapçık türü: alan basılmamışsa yuvarlaklar boş kalır ve '' döner. Düzen (2 ya da 4 kitapçık) sınav ayarından gelir.
  var nbk = fallback && fallback.books === 4 ? 4 : 2, bk = [], bF = 0, bI = -1;
  for (k = 0; k < nbk; k++) { var kb = bookletBubble(k, nbk), bv = (dk(S2.disc(kb[0], kb[1], nbk === 4 ? 1.35 : 1.5)) - base) * gain; bk.push(bv); if (bv >= FILL) { bF++; bI = k; } }
  var booklet = bF === 1 ? BOOKS[bI] : bF > 1 ? '?' : '';
  return { ok: true, n: n, choices: choices, cfgOk: cfgOk, answers: answers, kalite: { esik: gr.esik, kayma: Math.round(sh * 10) / 10, kontrast: Math.round(span), sb: sb }, no: joinDigits(noCols), noUzun: longerNos(genisNo, noCols), booklet: booklet, H: best.H, rot: best.rot };
}

/* Düzeltilmiş bir bölgeyi keser (ör. ad soyad kutusu). ppm: milimetre başına piksel */
function crop(g, w, h, H, box, ppm) {
  var cw = Math.round(box.w * ppm), ch = Math.round(box.h * ppm), o = new Uint8Array(cw * ch);
  for (var y = 0; y < ch; y++) for (var x = 0; x < cw; x++) {
    var p = project(H, box.x + (x + 0.5) / ppm, box.y + (y + 0.5) / ppm), ix = Math.round(p[0]), iy = Math.round(p[1]);
    o[y * cw + x] = (ix < 0 || iy < 0 || ix >= w || iy >= h) ? 255 : g[iy * w + ix];
  }
  return { g: o, w: cw, h: ch };
}

/* key: 'ABCD…' ('-' veya boşluk: soru iptal; anahtarın bittiği yerden sonraki sorular puanlanmaz). penalty: kaç yanlış bir doğruyu götürür (0: götürmez) */
function score(answers, key, penalty) {
  var D = 0, Y = 0, B = 0, cnt = 0;
  for (var i = 0; i < answers.length; i++) {
    var kk = key[i] ? LET.indexOf(key[i].toUpperCase()) : -1; if (kk < 0) continue; // ''.indexOf 0 döner: eksik anahtar A sayılmasın
    cnt++;
    var p = answers[i].pick;
    if (p === -1) B++; else if (p === kk) D++; else Y++;
  }
  var net = penalty ? D - Y / penalty : D;
  return { D: D, Y: Y, B: B, cnt: cnt, net: net, puan: cnt ? Math.max(0, net) / cnt * 100 : 0 };
}

/*
 * Ders aralıklarını çözer. Her satır bir ders: "Türkçe 1-20", "Matematik: 21-40".
 * Döner: { sections: [{ name, from, to }] (from/to 1'den başlar, dahil), errors: [metin] }.
 */
function parseSections(text, n) {
  var sections = [], errors = [], used = {};
  String(text || '').split(/\r?\n/).forEach(function (line, li) {
    var t = line.trim(); if (!t) return;
    var m = t.match(/^(.*?)[\s:=]*(\d+)\s*[-–—]\s*(\d+)\s*$/);
    if (!m || !m[1].trim()) { errors.push((li + 1) + '. satır anlaşılmadı; "Türkçe 1-20" biçiminde yazın.'); return; }
    var name = m[1].trim().replace(/[:=]+$/, '').trim(), from = +m[2], to = +m[3];
    if (from > to) { var tmp = from; from = to; to = tmp; }
    if (from < 1 || (n && to > n)) { errors.push(name + ': ' + from + '–' + to + ' aralığı kâğıttaki soru sayısını (' + n + ') aşıyor.'); return; }
    for (var q = from; q <= to; q++) if (used[q]) { errors.push(name + ': ' + q + '. soru "' + used[q] + '" dersinde de var.'); return; }
    for (q = from; q <= to; q++) used[q] = name;
    sections.push({ name: name, from: from, to: to });
  });
  return { sections: sections, errors: errors };
}

/* Her ders için score() sonucunu döner (aynı sırayla). */
function scoreSections(answers, key, penalty, sections) {
  return sections.map(function (s) {
    return score(answers.slice(s.from - 1, s.to), String(key).slice(s.from - 1, s.to), penalty);
  });
}

/* ---------- sabit sütunlu TXT/DAT çıktısı ---------- */
// Mevcut otomasyonların okuduğu sabit genişlikli satırlar. Düzen her satıra bir alan olarak yazılır:
//   no:10  öğrenci numarası (sola dayalı, boşlukla doldurulur)   no0:10  sağa dayalı, sıfırla doldurulur
//   kitapcik:1   cevaplar (genişlik verilmezse soru sayısı)   sira:4   bosluk:3   sabit:METİN
// Cevaplarda boş soru boşluk, çift işaret * olur.
//   ad:20  ad soyad (büyük harf; kurum panelinde)   sinif:4  sınıf / şube (kurum panelinde)
var LAYOUT_FIELDS = ['no', 'no0', 'kitapcik', 'cevaplar', 'sira', 'bosluk', 'sabit', 'ad', 'sinif'];
function parseLayout(text) {
  var fields = [], errors = [];
  String(text || '').split(/\r?\n/).forEach(function (raw, i) {
    var line = raw.trim(); if (!line) return;
    var m = /^([a-zçğıöşü0]+)\s*(?::\s*(.*))?$/i.exec(line);
    var name = m ? m[1].toLocaleLowerCase('tr-TR').replace('kitapçık', 'kitapcik').replace('boşluk', 'bosluk').replace('sıra', 'sira').replace('sınıf', 'sinif').replace('şube', 'sinif') : '';
    if (!m || LAYOUT_FIELDS.indexOf(name) < 0) { errors.push((i + 1) + '. satır anlaşılamadı: "' + line + '".'); return; }
    var arg = m[2] === undefined ? '' : m[2];
    if (name === 'sabit') { fields.push({ f: name, text: arg }); return; }
    var w = arg === '' ? (name === 'cevaplar' ? 0 : name === 'kitapcik' ? 1 : NaN) : parseInt(arg, 10);
    if (!(w >= 0) || w > 500 || (arg !== '' && !/^\d+$/.test(arg.trim()))) { errors.push((i + 1) + '. satırda genişlik geçersiz: "' + line + '".'); return; }
    fields.push({ f: name, w: w });
  });
  return { fields: fields, errors: errors };
}
function fit(s, w, right, padCh) {
  s = String(s); padCh = padCh || ' ';
  if (s.length > w) return right ? s.slice(s.length - w) : s.slice(0, w);
  var pad = new Array(w - s.length + 1).join(padCh);
  return right ? pad + s : s + pad;
}
/* rec: { no, booklet, answers:[{pick}], n, ad, sinif }, idx: 1'den başlayan sıra */
function fixedLine(fields, rec, idx) {
  var out = '';
  fields.forEach(function (x) {
    if (x.f === 'sabit') out += x.text;
    else if (x.f === 'bosluk') out += fit('', x.w);
    else if (x.f === 'sira') out += fit(idx, x.w, true, '0');
    else if (x.f === 'no') out += fit((rec.no || '').replace(/\?/g, ' '), x.w);
    else if (x.f === 'no0') out += /\?/.test(rec.no || '') ? fit('', x.w) : fit((rec.no || '').replace(/\D/g, ''), x.w, true, '0'); // eksik okunan numara başka bir numaraya dönüşmesin
    else if (x.f === 'kitapcik') out += fit(/^[A-D]$/.test(rec.booklet || '') ? rec.booklet : '', x.w);
    else if (x.f === 'ad') out += fit(String(rec.ad || '').toLocaleUpperCase('tr-TR').replace(/\s+/g, ' ').trim(), x.w);
    else if (x.f === 'sinif') out += fit(String(rec.sinif || '').trim(), x.w);
    else if (x.f === 'cevaplar') {
      var a = (rec.answers || []).map(function (q) { return q.pick >= 0 ? LET[q.pick] : q.pick === -2 ? '*' : ' '; }).join('');
      out += fit(a, x.w || a.length);
    }
  });
  return out;
}

/* Kontrol kuyruğu: kâğıtlardaki şüpheli ve çift işaretli soruların sırası. */
function reviewQueue(sheets) {
  var q = [];
  sheets.forEach(function (s) {
    if (!s.ok) return;
    s.answers.forEach(function (a, i) { if (a.st === 'supheli' || a.st === 'cift') q.push({ id: s.id, q: i }); });
  });
  return q;
}

export { edgeTraces, longerNos, sureDigit, isBilevel, gradeRows, alignMarks, emptyLevels, faintLimit, digitOf, joinDigits, placed, why, qualityNote, BOOK4, bookGeom, QRB, examCode, qrText, parseQr, PW, PH, NAME, ANS, ANS2, MAXQ, geom, NO, BOOK, BOOKS, LET, FILL, MAYBE, bubble, digitBubble, bookletBubble, formPrims, readPage, crop, score, parseSections, scoreSections, project, configBits, parseLayout, fixedLine, reviewQueue };
