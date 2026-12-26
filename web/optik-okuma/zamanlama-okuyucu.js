// Zamanlama izli (cihaz tipi) optik formları sıradan bir tarayıcı taramasından okur.
//
// Cihazla okunan formlarda köşe karesi yoktur; kâğıdın bir kenarında her satır için bir siyah çizgi
// ("zamanlama izi") bulunur. Cihaz bu izleri sayarak satırı bulur, sütunu sabit adımdan hesaplar. Bu modül
// aynı mantığı görüntü üzerinde uygular: izleri bulur, izlerden geçen doğruyu çıkarır (eğiklik), iz aralığından
// ölçeği hesaplar ve her yuvarlağın yerini KENDİ satırının izinden ölçer. Böylece kâğıt tarayıcıda kaysa,
// eğik girse ya da hafif esnese de satırlar kaçmaz.
//
// Şablon bir "ızgara haritası"dır: satır/sütun numaralarıyla alanlar. Cihaz okuyucuların koordinat tanım
// dosyaları da (FMT) aynı bilgiyi satır/sütun olarak taşır; bu yüzden ileride FMT içe alma bu biçime çevrilir.
// Saf hesap; DOM'a ve ağa dokunmaz. Kâğıt bilgisayardan çıkmaz.
import { edgeTraces, longerNos, sureDigit, isBilevel, FILL, MAYBE, digitOf, joinDigits, gradeRows, alignMarks } from './logic.js';

/** Varsayılan ölçüler (mm). Şablon bunları ezebilir. 1/6 inç = 4,233 mm cihaz formlarında yaygın adımdır. */
export const VARSAYILAN = {
  satirAdimi: 4.233, // ardışık iki zamanlama izi arası
  kolonAdimi: 4.233, // ardışık iki sütun arası
  ilkKolon: 12, // izin merkezinden 0. sütunun merkezine uzaklık
  yaricap: 1.25, // örnekleme dairesi yarıçapı
  izEn: 5, // izin uzun kenarı (yaklaşık; arama için)
  izBoy: 1.5, // izin kısa kenarı (yaklaşık)
  kenar: 'sol', // izlerin formdaki asıl yeri: 'sol' | 'sag'
};

/* ---------- görüntü yardımcıları ---------- */
function otsu(vals) {
  const hist = new Float64Array(256);
  for (let i = 0; i < vals.length; i++) hist[vals[i]]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = -1, thr = 128;
  for (let i = 0; i < 256; i++) {
    wB += hist[i]; if (!wB) continue;
    const wF = vals.length - wB; if (!wF) break;
    sumB += i * hist[i];
    const d = sumB / wB - (sum - sumB) / wF, v = wB * wF * d * d;
    if (v > best) { best = v; thr = i; }
  }
  return thr;
}

/** Bir dikey şeritteki koyu bileşenler (4-komşuluk). Döner: [{x, y, n, w, h}] — x, y ağırlık merkezi. */
function stripBlobs(g, w, h, x0, x1, thr) {
  const sw = x1 - x0, seen = new Uint8Array(sw * h), stack = new Int32Array(sw * h), out = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < sw; x++) {
    const id = y * sw + x;
    if (seen[id] || g[y * w + x0 + x] > thr) continue;
    let sp = 0, n = 0, sx = 0, sy = 0, minx = x, maxx = x, miny = y, maxy = y;
    stack[sp++] = id; seen[id] = 1;
    while (sp) {
      const c = stack[--sp], cy = (c / sw) | 0, cx = c - cy * sw;
      n++; sx += cx; sy += cy;
      if (cx < minx) minx = cx; if (cx > maxx) maxx = cx; if (cy < miny) miny = cy; if (cy > maxy) maxy = cy;
      if (cx > 0) { const q = c - 1; if (!seen[q] && g[cy * w + x0 + cx - 1] <= thr) { seen[q] = 1; stack[sp++] = q; } }
      if (cx < sw - 1) { const q = c + 1; if (!seen[q] && g[cy * w + x0 + cx + 1] <= thr) { seen[q] = 1; stack[sp++] = q; } }
      if (cy > 0) { const q = c - sw; if (!seen[q] && g[(cy - 1) * w + x0 + cx] <= thr) { seen[q] = 1; stack[sp++] = q; } }
      if (cy < h - 1) { const q = c + sw; if (!seen[q] && g[(cy + 1) * w + x0 + cx] <= thr) { seen[q] = 1; stack[sp++] = q; } }
    }
    out.push({ x: x0 + sx / n, y: sy / n, n, w: maxx - minx + 1, h: maxy - miny + 1 });
  }
  return out;
}

/** Ortanca. */
const median = (a) => { const s = a.slice().sort((p, q) => p - q); return s.length ? s[s.length >> 1] : 0; };

/**
 * Bir şeritte zamanlama izi dizisini arar: benzer boyutlu, yatay uzun, aynı doğru üzerinde, düzenli aralıklı çizgiler.
 * Döner: { izler: [{x,y}] (yukarıdan aşağı), puan } ya da null.
 */
function findTrack(blobs, beklenen) {
  // Siyah beyaz taramada harf ve çember kırıntıları izlerden çok olabilir: hem ortanca boyda hem büyükler arasında aranır.
  const L = [0.5, 0.85].map((q) => trackBySize(blobs, beklenen, q)).filter(Boolean), fark = (t) => Math.abs(t.izler.length - beklenen) * 3 - t.puan;
  return L.sort((p, q) => fark(p) - fark(q))[0] || null;
}
function trackBySize(blobs, beklenen, q) {
  // yatay uzun ve en az birkaç piksel büyüklüğünde bileşenler
  let c = blobs.filter((b) => b.n >= 12 && b.w >= b.h * 1.6 && b.w <= b.h * 12);
  if (c.length < Math.max(4, beklenen * 0.6)) return null;
  // boyut kümesi: seçilen boya yakın olanlar
  const mA = c.map((b) => b.n).sort((p, r) => p - r)[Math.floor(c.length * q)];
  c = c.filter((b) => b.n > mA * 0.45 && b.n < mA * 2.2);
  // aynı doğru üzerindekiler: eğim taramalı oylama (x - a*y değerlerinin en kalabalık kümesi), sonra en küçük kareler
  c.sort((a, b) => a.y - b.y);
  const mW = median(c.map((b) => b.w)), bin = Math.max(4, mW * 0.6);
  let a = 0, b0 = 0, enIyi = -1;
  for (let aa = -0.14; aa <= 0.1401; aa += 0.004) {
    const say = new Map();
    for (const p of c) { const k = Math.round((p.x - aa * p.y) / bin); say.set(k, (say.get(k) || 0) + 1); }
    for (const [k, n] of say) { const t = n + 0.5 * ((say.get(k - 1) || 0) + (say.get(k + 1) || 0)); if (t > enIyi) { enIyi = t; a = aa; b0 = k * bin; } }
  }
  for (let tur = 0; tur < 3; tur++) {
    const tol = tur === 0 ? bin * 2 : mW * 0.6;
    const s = c.filter((p) => Math.abs(p.x - (a * p.y + b0)) < tol);
    if (s.length < 4) return null;
    const my = s.reduce((t, p) => t + p.y, 0) / s.length, mx = s.reduce((t, p) => t + p.x, 0) / s.length;
    let num = 0, den = 0; for (const p of s) { num += (p.y - my) * (p.x - mx); den += (p.y - my) ** 2; }
    a = den ? num / den : 0; b0 = mx - a * my; if (tur === 2) c = s;
  }
  if (Math.abs(a) > 0.2) return null; // ~11°'den fazla eğiklik: iz değil
  // aralık düzeni: ardışık farkların ortancası
  const dy = []; for (let i = 1; i < c.length; i++) dy.push(c[i].y - c[i - 1].y);
  const p = median(dy);
  if (!(p > 0)) return null;
  const duzensiz = dy.filter((d) => Math.abs(d - p) > p * 0.35).length;
  return { izler: c.map((q) => ({ x: q.x, y: q.y, w: q.w, h: q.h })), egim: a, adim: p, puan: c.length - 2 * duzensiz };
}


/**
 * Sayfanın iki kenarında zamanlama izi dizisini arar; beklenen sayıya en yakın ve en düzenli olanı döndürür.
 * Döner: { izler: [{x, y, w, h}] (yukarıdan aşağı), egim, adim (piksel), kenar: 'sol'|'sag', puan } ya da null.
 * Şablon hazırlarken (boş formun taramasından) iz sayısını ve yerlerini görmek için de kullanılır.
 */
export function izBul(g, w, h, beklenen = 0) {
  // koyu eşik: kenar şeritlerinin Otsu değeri (kâğıt + izler)
  const sw = Math.max(20, Math.round(w * 0.22)); // kenar boşluğu geniş formlar ve eğik besleme için geniş şerit
  const sample = new Uint8Array(Math.ceil(h / 2) * Math.ceil(sw / 2) * 2);
  let si = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < sw; x += 2) { sample[si++] = g[y * w + x]; if (si < sample.length) sample[si++] = g[y * w + (w - 1 - x)]; }
  const thr = Math.min(otsu(sample.subarray(0, si)), 150);
  const sol = findTrack(stripBlobs(g, w, h, 0, sw, thr), beklenen || 8);
  const sag = findTrack(stripBlobs(g, w, h, w - sw, w, thr), beklenen || 8);
  const fark = (t) => (t ? (beklenen ? Math.abs(t.izler.length - beklenen) * 3 : 0) - t.puan : Infinity);
  const tr = fark(sol) <= fark(sag) ? sol : sag;
  if (!tr) return null;
  return Object.assign(tr, { kenar: tr === sol ? 'sol' : 'sag' });
}

/* ---------- şablon ---------- */
/** Alanın hücreleri: cevap → [soru][şık], numara → [hane][rakam], kitapcik → [seçenek]. Her hücre {satir, kolon}. */
export function alanHucreleri(f) {
  const yon = f.yon || 'satir'; // 'satir': sorular aşağı, şıklar sağa | 'kolon': sorular sağa, şıklar aşağı
  if (f.hucreler) return f.hucreler; // her hücresi tek tek ölçülmüş alan (şablon düzenleyicisinden dönüştürülen)
  const adim = f.adim || 1; // şıklar arası sütun adımı (ızgara formlarında 1; ölçülerek tanımlanan formda kesirli olabilir)
  if (f.tur === 'cevap') {
    const out = [];
    for (let i = 0; i < f.adet; i++) {
      const row = [];
      for (let k = 0; k < f.sik; k++) row.push(yon === 'satir' ? { satir: f.satir + i, kolon: f.kolon + k * adim } : { satir: f.satir + k, kolon: f.kolon + i * adim });
      out.push(row);
    }
    return out;
  }
  if (f.tur === 'numara') {
    const out = [];
    for (let c = 0; c < f.hane; c++) { const col = []; for (let d = 0; d < 10; d++) col.push({ satir: f.satir + d, kolon: f.kolon + c }); out.push(col); }
    return out;
  }
  if (f.tur === 'kitapcik') return f.secenek.map((_, k) => ({ satir: f.satir, kolon: f.kolon + k }));
  return [];
}

/** Şablonun özeti ve tutarlılık denetimi. Döner: { n, choices, hatalar: [] }. */
export function sablonDenetle(tpl) {
  const hatalar = [], S = Object.assign({}, VARSAYILAN, tpl);
  if (!(S.satirSayisi > 3)) hatalar.push('Zamanlama izi (satır) sayısı girilmeli.');
  let n = 0, choices = 0; const dolu = new Map();
  for (const f of tpl.alanlar || []) {
    const h = alanHucreleri(f).flat();
    for (const c of h) {
      if (c.satir < 0 || c.satir >= S.satirSayisi) hatalar.push(`${f.ad || f.tur}: ${c.satir + 1}. satır formda yok.`);
      const key = c.satir + ':' + c.kolon;
      if (dolu.has(key)) hatalar.push(`${f.ad || f.tur} ile ${dolu.get(key)} aynı yuvarlağı kullanıyor (satır ${c.satir + 1}, sütun ${c.kolon + 1}).`);
      else dolu.set(key, f.ad || f.tur);
    }
    if (f.tur === 'cevap') { n = Math.max(n, (f.bas || 1) + f.adet - 1); choices = Math.max(choices, f.sik); }
  }
  return { n, choices, hatalar: [...new Set(hatalar)].slice(0, 20) };
}

/* ---------- okuma ---------- */
/**
 * Sayfayı okur. g: gri tonlu Uint8Array (0 siyah, 255 beyaz), w, h: piksel; tpl: ızgara şablonu.
 * Döner: { ok, error?, n, choices, answers: [{a: 'A'|''|'*', f: koyuluklar, s: 'ok'|'bos'|'cift'|'supheli'|'silinti'}],
 *          no, booklet, kalite: {izSayisi, egimDerece, dpi, ters}, uyarilar: [] }
 */
export function zamanlamaOku(g, w, h, tpl) {
  const S = Object.assign({}, VARSAYILAN, tpl), uyarilar = [];
  const tr = izBul(g, w, h, S.satirSayisi);
  if (!tr) return { ok: false, error: 'Zamanlama izleri bulunamadı. Formun iz bulunan kenarı taramada tam görünmeli.' };
  const bulunanKenar = tr.kenar;
  const ters = bulunanKenar !== S.kenar; // kâğıt 180° dönük taranmış
  let izler = tr.izler.slice();
  if (izler.length !== S.satirSayisi) {
    const eksik = onar(izler, S.satirSayisi, tr);
    if (!eksik) return { ok: false, error: `Zamanlama izi sayısı ${izler.length}, şablonda ${S.satirSayisi}. Yanlış şablon ya da kesik tarama olabilir.` };
    izler = eksik; uyarilar.push('Bazı zamanlama izleri silik; aralıktan tamamlandı.');
  }
  if (ters) izler.reverse();
  // 3) yön: t = izler boyunca (satır 0 → son), n = sayfanın içine doğru dik vektör
  const t0 = izler[0], t1 = izler[izler.length - 1];
  const L = Math.hypot(t1.x - t0.x, t1.y - t0.y), tx = (t1.x - t0.x) / L, ty = (t1.y - t0.y) / L;
  // sol kenardaki izde t aşağı (0,1) iken sayfanın içi sağdır: n = (ty, -tx) = (1, 0). Sağ kenarda işaret döner.
  // Kâğıt ters taranmışsa izler ters sıralandığı için t yukarı döner ve n kendiliğinden sola bakar.
  const isaret = S.kenar === 'sol' ? 1 : -1;
  const nx = ty * isaret, ny = -tx * isaret;
  const pxmm = (L / (izler.length - 1)) / S.satirAdimi; // milimetre başına piksel
  const dpi = pxmm * 25.4;
  // 4) örnekleyici: dairesel ortalama (bilineer değil; yarıçap birkaç piksel olduğu için yeterli)
  const R0 = Math.max(1.5, S.yaricap * pxmm);
  function disk(cx, cy, R = R0, R2 = R * R) {
    let s = 0, k = 0;
    const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(w - 1, Math.ceil(cx + R)), y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(h - 1, Math.ceil(cy + R));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const dx = x - cx, dy = y - cy; if (dx * dx + dy * dy <= R2) { s += g[y * w + x]; k++; } }
    return k ? s / k : 255;
  }
  // izin kendi koyuluğu = "tam siyah" referansı
  const siyah = median(izler.map((p) => disk(p.x, p.y)));
  // hücre merkezi: kendi satırının izinden n yönünde (ilkKolon + kolon*kolonAdimi) mm
  // izlerin satır boyunca yerel adımı da kullanılır (kâğıt esnemesi): ölçek her satır için iki komşu izden
  // yerel ölçek: satırın çevresindeki izlerin aralığı (telefonla eğik çekimde kâğıdın uzak kenarı küçülür)
  const yerel = izler.map((_, i) => {
    const a = Math.max(0, i - 3), b = Math.min(izler.length - 1, i + 3);
    return Math.hypot(izler[b].x - izler[a].x, izler[b].y - izler[a].y) / (b - a) / S.satirAdimi;
  });
  function merkez(c) {
    // kesirli satır: iki iz arasında doğrusal ara değer (yuvarlakları izle tam hizalı olmayan formlar)
    const s0 = Math.max(0, Math.min(izler.length - 1, c.satir)), i0 = Math.min(izler.length - 2, Math.floor(s0)), t = s0 - i0;
    const a = izler[i0], b = izler[i0 + 1], px = a.x + (b.x - a.x) * t, py = a.y + (b.y - a.y) * t;
    const olc = S.yerelOlcek === false ? pxmm : yerel[i0] + (yerel[i0 + 1] - yerel[i0]) * t;
    const d = (S.ilkKolon + c.kolon * S.kolonAdimi) * olc;
    return [px + nx * d, py + ny * d];
  }
  // satırın yerel beyazı: o satırda yuvarlakların arasındaki kâğıt (gölge ve sararma düzeltmesi)
  const beyazCache = new Map();
  function beyaz(satir) {
    if (beyazCache.has(satir)) return beyazCache.get(satir);
    const v = [];
    for (let k = -1; k < 60; k += 1) {
      const m = merkez({ satir, kolon: k + 0.5 });
      if (m[0] < 2 || m[1] < 2 || m[0] > w - 3 || m[1] > h - 3) continue;
      v.push(g[Math.round(m[1]) * w + Math.round(m[0])]);
    }
    const b = v.length ? median(v.sort((a, b) => b - a).slice(0, Math.max(1, v.length >> 1))) : 255;
    beyazCache.set(satir, b); return b;
  }
  const koyu = (c, o, R, yb) => { const wl = yb || beyaz(c.satir), m = merkez(c), v = disk(m[0] + (o ? o[0] : 0), m[1] + (o ? o[1] : 0), R); const t = (wl - v) / Math.max(30, wl - siyah); return t < 0 ? 0 : t > 1 ? 1 : t; };

  const at = (x, y) => { const ix = Math.round(x), iy = Math.round(y), t = ix < 0 || iy < 0 || ix >= w || iy >= h ? 0 : (255 - g[iy * w + ix]) / Math.max(30, 255 - siyah); return t < 0 ? 0 : t > 1 ? 1 : t; };

  // sorunun kendi çevresindeki kâğıt beyazı (gölge sayfanın bir yanından öbürüne değişir): yuvarlakların arasındaki parlak örnekler
  const satirBeyazi = (P, o, adim) => {
    const v = [], a = P[0], b = P[P.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
    for (let s = -0.5 * adim; s <= L + 0.5 * adim; s += adim * 0.15) for (let t = -0.45 * adim; t <= 0.45 * adim; t += adim * 0.15) {
      const x = Math.round(a[0] + o[0] + ux * s - uy * t), y = Math.round(a[1] + o[1] + uy * s + ux * t); if (x >= 0 && y >= 0 && x < w && y < h) v.push(g[y * w + x]);
    }
    return v.sort((p, q) => p - q)[Math.floor(v.length * 0.85)] || 255;
  };

  // 5) alanları ölç: satırın yeri izden gelir, kâğıdın izden uzak yerdeki kıvrımı işaretlerin ve çemberlerin kendisinden düzeltilir
  const alanlar = tpl.alanlar || [];
  const cevapDeger = [];
  // Kıvrım izden uzaklaştıkça büyür: alanlar izden uzağa doğru sırayla hizalanır, her alan iz tarafındaki en yakın alanda
  // bulunan kaymadan başlar.
  const bilinen = []; // {kolon, satir: [satır], off: [[dx, dy]]}
  const beklenenKayma = (kolon, satir) => {
    const b = bilinen.filter((x) => x.kolon < kolon - 1).sort((p, q) => q.kolon - p.kolon)[0]; if (!b) return [0, 0];
    let j = 0; b.satir.forEach((s, i) => { if (Math.abs(s - satir) < Math.abs(b.satir[j] - satir)) j = i; });
    return [b.off[j][0], b.off[j][1]];
  };
  let cemberR = 0; // önceki alanda ölçülen çember yarıçapı
  const hizala = (satirlar, adim) => { // satirlar: satır × hücre
    const orta = (row, k) => row.reduce((t, c) => t + c[k], 0) / row.length, yer = satirlar.map((row) => [orta(row, 'kolon'), orta(row, 'satir')]);
    const off = alignMarks(at, satirlar.map((row) => row.map(merkez)), adim, cemberR || R0 / 0.75, yer.map((y) => beklenenKayma(y[0], y[1])), !!cemberR);
    if (off.r) cemberR = off.r;
    bilinen.push({ kolon: yer.reduce((t, y) => t + y[0], 0) / yer.length, satir: yer.map((y) => y[1]), off });
    return off;
  };
  const uzaklik = (f) => { const H = alanHucreleri(f).flat(); return H.reduce((t, c) => t + c.kolon, 0) / H.length; };
  for (const f of alanlar.filter((x) => x.tur === 'cevap').sort((p, q) => uzaklik(p) - uzaklik(q))) {
    const H = alanHucreleri(f), M = H.map((row) => row.map(merkez)), ara = [];
    if (M.length > 1) ara.push(Math.hypot(M[1][0][0] - M[0][0][0], M[1][0][1] - M[0][0][1])); if (M[0].length > 1) ara.push(Math.hypot(M[0][1][0] - M[0][0][0], M[0][1][1] - M[0][0][1]));
    const adim = ara.length ? Math.min(...ara) : R0 * 3, off = hizala(H, adim), Rg = Math.min(R0 * 1.8, adim * 0.48);
    H.forEach((row, i) => {
      const yb = satirBeyazi(M[i], off[i], adim);
      cevapDeger.push({ q: (f.bas || 1) - 1 + i, vs: row.map((c) => koyu(c, off[i], R0, yb)), genis: row.map((c) => koyu(c, off[i], Rg, yb)), row, o: off[i], yb, cember: !!off.r && !off[i][2] });
    });
  }
  // 6) karar: öteki okuyucularla aynı kural. Şık sayısı farklı alanlar ayrı değerlendirilir.
  const { n, choices } = sablonDenetle(tpl);
  const answers = Array.from({ length: n }, () => ({ a: '', f: [], s: 'bos', p: -1, sc: [] })), hepsi = [];
  let lim = 1;
  for (const k of new Set(cevapDeger.map((x) => x.vs.length))) {
    const L = cevapDeger.filter((x) => x.vs.length === k), gr = gradeRows(L.map((x) => x.vs), k, { genis: L.map((x) => x.genis), kuskulu: L.map((x) => x.o[2]) });
    if (L.length >= 8) lim = Math.min(lim, gr.fl.lim);
    L.forEach((x, i) => {
      const r = gr.answers[i], s = r.why === 'silinti' ? 'silinti' : r.st;
      hepsi.push(...x.vs); x.r = r;
      answers[x.q] = { a: r.pick === -2 ? '*' : s === 'supheli' || r.pick < 0 ? '' : HARF[r.pick], f: x.vs.map((v) => Math.round(v * 100) / 100), s, p: r.pick, sc: r.sc, w: r.why };
    });
  }
  const esik = kagitEsigi(hepsi);
  // hizalama denetimi: işaretli yuvarlakta koyuluk merkezde olmalı; yarım adım yana kaymış noktalar daha koyuysa
  // şablon kâğıda oturmamıştır (yanlış şablon, telefonla eğik çekim). Sessizce yanlış okumak yerine reddedilir.
  let isaretli = 0, kayik = 0;
  for (const x of cevapDeger) {
    if (x.cember) { isaretli++; continue; } // yer basılı çemberlerden bulundu; işaret ortada değilse öğrenci öyle çizmiştir
    const j = x.vs.indexOf(Math.max(...x.vs)); if (x.vs[j] < esik) continue;
    isaretli++;
    // yan noktalar: komşu şıklara doğru yarım aralık (kenardaki şıkta komşunun yansıması)
    const c = x.row[j], nb = x.row[j + 1] || x.row[j - 1];
    if (!nb) continue;
    const ds = (nb.satir - c.satir) / 2, dc = (nb.kolon - c.kolon) / 2;
    const yan = [{ satir: c.satir - ds, kolon: c.kolon - dc }, { satir: c.satir + ds, kolon: c.kolon + dc }];
    if (Math.max(...yan.map((y) => koyu(y, x.o, R0, x.yb))) > x.vs[j] * 0.92) kayik++;
  }
  if (isaretli >= 10 && kayik / isaretli > 0.15) {
    return { ok: false, error: 'Şablon kâğıda oturmadı: işaretler yuvarlakların ortasında değil. Kâğıt düz taranmamış (telefonla eğik çekim) ya da şablon bu forma ait değil. Tarayıcıyla düz tarayın.', kalite: { kayikOran: Math.round(100 * kayik / isaretli) } };
  }
  if (isaretli && kayik / isaretli > 0.05) uyarilar.push('Bazı işaretler yuvarlağın ortasından kaymış görünüyor; sonuçları kontrol edin.');
  // inceleme ekranı için her sorunun şık merkezleri (görüntü pikseli) ve yarıçap
  const geo = new Array(n);
  for (const x of cevapDeger) geo[x.q] = { c: x.row.map((c) => { const m = merkez(c); return [m[0] + x.o[0], m[1] + x.o[1]]; }), r: R0 / 0.75 };
  // 7) numara ve kitapçık: her sütunda en koyu, eşiği geçen ve rakibinden belirgin olan
  let no = '', noUzun = [], booklet = '';
  for (const f of alanlar) {
    if (f.tur === 'numara') {
      // tek ve belirgin işaret → rakam; iki işaret ya da soluk işaret → '?' (sütun boş sayılıp numara kısalırsa kâğıt başka
      // öğrenciye yazılırdı). Koyuluk, kâğıdın eşiği FILL'e oturacak biçimde ölçeklenir; karar öteki okuyucularla aynıdır.
      // Soluk işaret, aynı rakamın öteki sütunlardaki boş hâline göre aranır (basılı rakamların koyuluğu farklıdır).
      const H = alanHucreleri(f), M = H.map((col) => col.map(merkez)), adim = Math.min(...[M[0][1], M[1] && M[1][0]].filter(Boolean).map((p) => Math.hypot(p[0] - M[0][0][0], p[1] - M[0][0][1])));
      const off = hizala(H[0].map((_, d) => H.map((col) => col[d])), adim), D = H.map((col) => col.map((c, d) => koyu(c, off[d])));
      const baski = D[0].map((_, d) => D.map((v) => v[d]).sort((x, y) => x - y)[Math.floor((D.length - 1) / 4)]);
      const bad = off.map((o) => o[2]);
      const genis = H.map((col) => col.map((c, d) => koyu(c, off[d], Math.min(R0 * 1.8, adim * 0.48)))), kenarda = edgeTraces(genis);
      const haneler = D.map((vs, hane) => {
        const bos = Math.min(vs.slice().sort((x, y) => x - y)[Math.floor((vs.length - 1) / 2)], esik * 0.6);
        const kat = FILL / (esik - bos), yumusak = Math.max(kat, lim < 1 ? MAYBE / (1.3 * lim) : 0);
        const rakam = sureDigit(digitOf(vs.map((v) => (v - bos) * kat), vs.map((v, d) => (v - (D.length >= 3 ? Math.max(bos, Math.min(baski[d], bos + 0.15)) : bos)) * yumusak)), bad);
        return rakam === ' ' && kenarda[hane] ? '?' : rakam;
      });
      no = joinDigits(haneler); noUzun = longerNos(genis, haneler);
      if (/\?/.test(no)) uyarilar.push('Öğrenci numarasında emin olunamayan hane var.');
    } else if (f.tur === 'kitapcik') {
      const vs = alanHucreleri(f).map((c) => koyu(c)), ok = vs.map((v, j) => [v, j]).filter(([v]) => v >= esik);
      booklet = ok.length === 1 ? f.secenek[ok[0][1]] : '';
      if (ok.length !== 1) uyarilar.push('Kitapçık türü okunamadı.');
    }
  }
  const okm = []; answers.forEach((x, q) => { if (x.s === 'ok' && geo[q]) okm.push(geo[q].c[x.p]); });
  const sb = isBilevel({ px: (x, y) => g[Math.max(0, Math.min(h - 1, Math.round(y))) * w + Math.max(0, Math.min(w - 1, Math.round(x)))] }, okm, R0 * 0.7);
  const supheli = answers.filter((x) => x.s === 'supheli' || x.s === 'silinti').length;
  if (supheli) uyarilar.push(`${supheli} soru kontrol edilmeli (hafif ya da silinmiş işaret).`);
  return {
    ok: true, n, choices, answers, geo, no, noUzun, booklet, esik: Math.round(esik * 100) / 100,
    kalite: { izSayisi: tr.izler.length, egimDerece: Math.round(Math.atan(tr.egim) * 1800 / Math.PI) / 10, dpi: Math.round(dpi), ters, sb },
    uyarilar,
  };
}

const HARF = 'ABCDEFGH';

/** Eksik izleri düzenli aralıktan tamamlar (en fazla %10). Fazla iz varsa en düzensiz olanlar atılır. */
function onar(izler, beklenen, tr) {
  const eksikSayi = beklenen - izler.length;
  if (Math.abs(eksikSayi) > Math.max(1, Math.round(beklenen * 0.1))) return null;
  const p = tr.adim, out = [izler[0]];
  for (let i = 1; i < izler.length; i++) {
    const d = izler[i].y - out[out.length - 1].y, k = Math.round(d / p);
    if (k < 1) continue; // aynı yerde ikinci bileşen (lekenin parçası)
    for (let j = 1; j < k; j++) { const a = out[out.length - 1]; out.push({ x: a.x + tr.egim * p, y: a.y + p, sentetik: true }); }
    out.push(izler[i]);
  }
  return out.length === beklenen ? out : null;
}

/** Kâğıda özgü işaret eşiği (0–1 koyuluk). Boş ve dolu kümeleri belirginse araya, değilse sabit 0,4. */
export function kagitEsigi(vals) {
  if (vals.length < 8) return 0.4;
  const q = Uint8Array.from(vals, (v) => Math.round(v * 255));
  const c = otsu(q) / 255, bos = vals.filter((v) => v < c), dolu = vals.filter((v) => v >= c);
  if (dolu.length < 2 || bos.length < 2) return 0.4;
  const mB = bos.reduce((s, v) => s + v, 0) / bos.length, mD = median(dolu);
  if (mD - mB < 0.2) return 0.4;
  // boşlara biraz yakın: hafif kurşun kalemi kaçırmamak için
  return Math.min(0.55, Math.max(0.22, mB + (mD - mB) * 0.42));
}

/** Okunan cevapları anahtarla puanlar. yanlisGoturu: 4 → 4 yanlış 1 doğruyu götürür, 0 → götürmez. */
export function puanla(answers, anahtar, yanlisGoturu = 4) {
  let D = 0, Y = 0, B = 0;
  anahtar.forEach((k, i) => {
    if (!k || k === '-') return; // iptal soru
    const a = answers[i] ? answers[i].a : '';
    if (!a) B++; else if (a === k) D++; else Y++;
  });
  const net = yanlisGoturu ? D - Y / yanlisGoturu : D;
  return { D, Y, B, net: Math.round(net * 100) / 100 };
}

/* ---------- şablon düzenleyicisiyle bağlantı ---------- */
/**
 * Şablon düzenleyicisinde (yayınevi formu gibi tıklanarak) tanımlanmış, ama köşe karesi yerine zamanlama izi olan
 * formun şablonunu ızgara şablonuna çevirir. tpl.izli: { izler: [{x,y}], kenar, adim } boş formun taramasında bulunur.
 * Her yuvarlak, en yakın iki iz arasındaki konumuyla (kesirli satır) ve ize dik uzaklığıyla (iz aralığı biriminde) saklanır.
 * merkezler: (alan) => alanın merkezleri, sablon-okuyucu.js'teki fieldCenters ile aynı biçim.
 */
export function izliSablon(tpl, merkezler, yaricapFn) {
  const Z = tpl.izli, iz = Z.izler, SA = VARSAYILAN.satirAdimi;
  const L = Math.hypot(iz[iz.length - 1].x - iz[0].x, iz[iz.length - 1].y - iz[0].y);
  const tx = (iz[iz.length - 1].x - iz[0].x) / L, ty = (iz[iz.length - 1].y - iz[0].y) / L, pxmm = L / (iz.length - 1) / SA;
  const isaret = Z.kenar === 'sol' ? 1 : -1, nx = ty * isaret, ny = -tx * isaret;
  // izin boyundaki konum (piksel) → kesirli satır
  const pos = iz.map((p) => (p.x - iz[0].x) * tx + (p.y - iz[0].y) * ty);
  function hucre([x, y]) {
    const u = (x - iz[0].x) * tx + (y - iz[0].y) * ty;
    let i = 0; while (i < pos.length - 2 && pos[i + 1] < u) i++;
    const t = (u - pos[i]) / (pos[i + 1] - pos[i]), satir = Math.max(0, Math.min(iz.length - 1, i + t));
    const a = iz[i], b = iz[i + 1], px = a.x + (b.x - a.x) * t, py = a.y + (b.y - a.y) * t;
    return { satir: Math.round(satir * 1000) / 1000, kolon: Math.round(((x - px) * nx + (y - py) * ny) / pxmm * 1000) / 1000 };
  }
  const alanlar = [];
  for (const f of tpl.alanlar || []) {
    if (f.tur === 'ad') continue;
    const C = merkezler(f);
    if (f.tur === 'cevap') alanlar.push({ tur: 'cevap', bas: f.bas, adet: f.adet, sik: f.sik, hucreler: C.map((row) => row.map(hucre)) });
    else if (f.tur === 'numara') alanlar.push({ tur: 'numara', hane: f.hane, hucreler: C.map((col) => col.map(hucre)) });
    else if (f.tur === 'kitapcik') alanlar.push({ tur: 'kitapcik', secenek: f.secenek.split ? f.secenek.split('') : f.secenek, hucreler: C.map(hucre) });
  }
  // örnekleme yarıçapı: düzenleyicinin yuvarlak yarıçapının ~%60'ı (kenar çizgisine taşmasın), milimetre biriminde
  let yr = 0.9;
  if (yaricapFn) { const rs = (tpl.alanlar || []).filter((f) => f.tur === 'cevap').map((f) => yaricapFn(f)); if (rs.length) yr = Math.max(0.4, Math.min(...rs) * 0.6 / pxmm); }
  return { satirSayisi: iz.length, satirAdimi: SA, kolonAdimi: 1, ilkKolon: 0, kenar: Z.kenar, yaricap: Z.yaricap || yr, alanlar };
}

/**
 * Zamanlama izli şablonla okuma; sonucu kurum panelinin yayınevi şablonu okumasıyla aynı biçimde döndürür
 * ({ pick, st, sc } cevaplar, geo, H birim matris: merkezler zaten görüntü pikselidir).
 */
export function izliOku(g, w, h, gridTpl) {
  const R = zamanlamaOku(g, w, h, gridTpl);
  if (!R.ok) return { ok: false, error: R.error };
  const answers = R.answers.map((x) => {
    const ans = { pick: x.p, st: x.s === 'silinti' ? 'supheli' : x.s, sc: x.sc };
    if (x.w) ans.why = x.w;
    return ans;
  });
  return {
    ok: true, n: R.n, choices: R.choices, cfgOk: true, answers, no: R.no, noUzun: R.noUzun, booklet: R.booklet,
    H: [1, 0, 0, 0, 1, 0, 0, 0], geo: R.geo, marks: [], warn: R.uyarilar.join(' '), kalite: R.kalite,
  };
}
