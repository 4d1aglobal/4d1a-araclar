// Yoklama / etüt formu: sınıf listesi basılı A4 form, öğretmen yalnızca gelmeyen, geç gelen ya da izinli öğrenciyi işaretler.
// Saf hesap; DOM'a ve ağa dokunmaz. Ölçüler milimetredir. Köşe işaretleri ve yön çubuğu cevap kâğıdıyla aynı yerdedir
// (logic.js MC, MK, ORI); böylece sayfa aynı okuma hattıyla düzeltilir, yuvarlaklar bu dosyadaki düzene göre okunur.
import { project, FILL, MAYBE, gradeRows, alignMarks } from '../logic.js';

const MC = [[12, 12], [198, 12], [198, 285], [12, 285]], MK = 7;
const ORI = { x: 21, y: 9.5, w: 14, h: 5 };
export const QRY = { x: 172, y: 19, s: 18 }; // karekod: yalnızca form kodu ve sayfa (ad yok)
export const TAG = '4D1A-YK1';
export const PER_COL = 32, PER_PAGE = 64;
const ROW = { y0: 54, dy: 7, x: [18, 106], num: 6, name: 8, b: [62, 70, 78], r: 2.2, samp: 1.5 };
export const STATUS = ['Y', 'G', 'I']; // yuvarlak sırası: yok, geç, izinli
export const LABEL = { V: 'Geldi', Y: 'Yok', G: 'Geç', I: 'İzinli' };

/** Sayfadaki i. satırın (0–63) k. yuvarlağının merkezi. */
export function rowBubble(i, k) {
  const c = Math.floor(i / PER_COL), r = i % PER_COL;
  return [ROW.x[c] + ROW.b[k], ROW.y0 + ROW.dy * r];
}

export const qrText = (kod, page) => `${TAG}|${kod}|${page}`;
export function parseQr(t) {
  const p = String(t || '').split('|');
  return p[0] === TAG && /^[a-z0-9]{4,12}$/.test(p[1] || '') && /^\d+$/.test(p[2] || '') ? { kod: p[1], page: +p[2] } : null;
}
export const pageCount = (rec) => Math.max(1, Math.ceil(rec.nos.length / PER_PAGE));

/**
 * Bir sayfanın çizim listesi (rect, circle, text, line). rec: { sinif, tarih, ders, nos }, names: Map(no → ad), page: 0'dan.
 * qrm: karekod modülleri { size, data }.
 */
export function yoklamaPrims(rec, names, page, qrm) {
  const p = [], n = pageCount(rec), list = rec.nos.slice(page * PER_PAGE, (page + 1) * PER_PAGE);
  for (const [x, y] of MC) p.push({ t: 'rect', x: x - MK / 2, y: y - MK / 2, w: MK, h: MK, fill: '#000' });
  p.push({ t: 'rect', x: ORI.x, y: ORI.y, w: ORI.w, h: ORI.h, fill: '#000' });
  p.push({ t: 'text', x: 18, y: 25.5, s: 'YOKLAMA FORMU', size: 4.6, weight: 700, color: '#000' });
  const tarih = rec.tarih ? new Date(rec.tarih + 'T12:00').toLocaleDateString('tr-TR') : '';
  p.push({ t: 'text', x: 18, y: 32, s: [rec.sinif ? `Şube: ${rec.sinif}` : 'Bütün öğrenciler', tarih && `Tarih: ${tarih}`, rec.ders && `Ders / etüt: ${rec.ders}`].filter(Boolean).join('   ·   ').slice(0, 95), size: 3.0, weight: 400, color: '#000' });
  p.push({ t: 'text', x: 18, y: 38, s: `Sayfa ${page + 1} / ${n}   ·   Öğretmen: ............................................   İmza: ..................`, size: 2.7, weight: 400, color: '#333' });
  p.push({ t: 'text', x: 18, y: 44, s: 'Yalnızca gelmeyen, geç gelen ya da izinli öğrencinin yuvarlağını kurşun kalemle doldurun. Boş satır "geldi" sayılır.', size: 2.5, weight: 400, color: '#333' });
  if (qrm && qrm.size) {
    const cell = QRY.s / qrm.size;
    for (let r = 0; r < qrm.size; r++) for (let c = 0; c < qrm.size; c++) if (qrm.data[r * qrm.size + c]) p.push({ t: 'rect', x: QRY.x + c * cell, y: QRY.y + r * cell, w: cell + 0.02, h: cell + 0.02, fill: '#000' });
  }
  for (let c = 0; c < 2; c++) {
    if (c && list.length <= PER_COL) break;
    const x0 = ROW.x[c], hy = ROW.y0 - 5.2;
    p.push({ t: 'text', x: x0 + ROW.name, y: hy, s: 'Öğrenci', size: 2.5, weight: 700, color: '#000' });
    ['Yok', 'Geç', 'İzin'].forEach((s, k) => p.push({ t: 'text', x: x0 + ROW.b[k], y: hy, s, size: 2.4, weight: 700, color: '#000', anchor: 'middle' }));
  }
  list.forEach((no, i) => {
    const c = Math.floor(i / PER_COL), r = i % PER_COL, x0 = ROW.x[c], y = ROW.y0 + ROW.dy * r;
    if (r % 2 === 0) p.push({ t: 'rect', x: x0, y: y - ROW.dy / 2, w: 84, h: ROW.dy, fill: '#f1f1f1' });
    p.push({ t: 'text', x: x0 + ROW.num, y: y + 1, s: String(page * PER_PAGE + i + 1), size: 2.4, weight: 400, color: '#555', anchor: 'end' });
    const ad = String(names.get(String(no)) || '').slice(0, 60);
    p.push({ t: 'text', x: x0 + ROW.name, y: y + 1.1, s: `${ad}${ad ? '  ' : ''}(${no})`, size: 2.9, weight: 400, color: '#000', max: ROW.b[0] - ROW.r - ROW.name - 1.5 }); // uzun ad kesilmez, sıkışarak sığar
    STATUS.forEach((s, k) => {
      const [bx, by] = rowBubble(i, k);
      p.push({ t: 'circle', cx: bx, cy: by, r: ROW.r, stroke: '#000', sw: 0.22, fill: '#fff' });
      p.push({ t: 'text', x: bx, y: by + 0.9, s: s === 'I' ? 'İ' : s, size: 2.4, weight: 400, color: '#a6a6a6', anchor: 'middle' });
    });
  });
  p.push({ t: 'text', x: 20, y: 286.2, s: 'Köşelerdeki siyah kareleri ve karekodu karalamayın. Form bu kurumun panelinde okunur; karekodda ad bulunmaz.', size: 2.2, weight: 400, color: '#777' });
  return p;
}

/**
 * Düzeltilmiş sayfadan satır işaretlerini okur. g: gri tonlu piksel dizisi, H: sayfa → görüntü dönüşümü (readPage'den), count: satır sayısı.
 * Döner: [{ st: 'V'|'Y'|'G'|'I'|'?', sc: [..] , supheli: bool }].
 */
export function readMarks(g, w, h, H, count) {
  const px = (x, y) => { const q = project(H, x, y), ix = Math.round(q[0]), iy = Math.round(q[1]); return ix < 0 || iy < 0 || ix >= w || iy >= h ? 255 : g[iy * w + ix]; };
  const disc = (cx, cy, r) => { let s = 0, n = 0; for (let dy = -r; dy <= r; dy += 0.3) for (let dx = -r; dx <= r; dx += 0.3) if (dx * dx + dy * dy <= r * r) { s += px(cx + dx, cy + dy); n++; } return s / n; };
  const rect = (x, y, rw, rh) => { let s = 0, n = 0; for (let yy = y; yy <= y + rh; yy += 0.4) for (let xx = x; xx <= x + rw; xx += 0.4) { s += px(xx, yy); n++; } return s / n; };
  let black = 0; for (const [x, y] of MC) black += rect(x - 2, y - 2, 4, 4); black /= 4;
  const ws = []; for (let y = 50; y <= 277; y += 6) for (let x = 20; x <= 190; x += 6) ws.push(px(x, y));
  ws.sort((a, b) => a - b);
  const white = ws[Math.floor(ws.length * 0.9)], span = Math.max(1, white - black);
  const dk = (v) => Math.max(0, Math.min(1, (white - v) / span));
  const at = (x, y) => dk(px(x, y));
  // karar cevap kâğıdıyla aynı: yuvarlak yerleri kâğıdın kıvrımına, eşik kaleme ve gölgeye uyar; soluk iz sessizce "geldi" sayılmaz
  const vals = [], genis = [], kuskulu = [];
  for (let c = 0; c * PER_COL < count; c++) {
    const rows = [];
    for (let i = c * PER_COL; i < Math.min(count, (c + 1) * PER_COL); i++) rows.push(STATUS.map((_, k) => rowBubble(i, k)));
    alignMarks(at, rows, ROW.dy, ROW.r).forEach(([dx, dy, bad], i) => {
      const row = rows[i].map((q) => [q[0] + dx, q[1] + dy]), v = [];
      // satır zemini (açık gri şerit) ve gölge: yuvarlakların arasındaki kâğıt
      for (let y = row[0][1] - 2.8; y <= row[0][1] + 2.8; y += 0.7) for (let x = row[0][0] - 3.6; x <= row[2][0] + 3.6; x += 0.7) v.push(px(x, y));
      v.sort((p, q) => p - q);
      const wl = v[Math.floor(v.length * 0.85)], f = wl > black + 10 ? white / wl : 1;
      vals.push(row.map((q) => dk(disc(q[0], q[1], ROW.samp) * f))); genis.push(row.map((q) => dk(disc(q[0], q[1], ROW.r * 1.15) * f))); kuskulu.push(bad);
    });
  }
  return gradeRows(vals, STATUS.length, { tol: 0.05, genis, kuskulu }).answers.map((a) => ({ st: a.st === 'bos' ? 'V' : a.pick >= 0 ? STATUS[a.pick] : '?', sc: a.sc, supheli: a.st === 'supheli' || a.st === 'cift' }));
}

/** Bir satırın kararı: hiç işaret yoksa geldi; tek işaret o durum; iki ya da daha çok işaret ya da silik işaret kontrol ister. */
export function decide(sc) {
  const F = sc.filter((s) => s >= FILL).length, M = sc.filter((s) => s >= MAYBE).length;
  const top = sc.indexOf(Math.max(...sc)), r2 = (s) => Math.round(s * 100) / 100;
  if (F >= 2) return { st: '?', sc: sc.map(r2), supheli: true };
  if (F === 1) return { st: STATUS[top], sc: sc.map(r2), supheli: M > 1 };
  if (M === 1) return { st: STATUS[top], sc: sc.map(r2), supheli: true };
  if (M >= 2) return { st: '?', sc: sc.map(r2), supheli: true };
  return { st: 'V', sc: sc.map(r2), supheli: false };
}

/**
 * Devamsızlık özeti. recs: yoklama kayıtları ({ tarih, sinif, nos, durum: { no: 'Y'|'G'|'I' } }); yalnız okunmuş ya da elle girilmiş kayıtlar sayılır.
 * Döner: Map(no → { ders, Y, G, I }) — ders: öğrencinin listede olduğu yoklama sayısı.
 */
export function attendanceSummary(recs, from = '', to = '') {
  const out = new Map();
  for (const r of recs) {
    if (!(r.okunan && r.okunan.length) && !r.elle) continue;
    if ((from && (r.tarih || '') < from) || (to && (r.tarih || '') > to)) continue;
    for (const no of r.nos) {
      const k = String(no); if (!out.has(k)) out.set(k, { ders: 0, Y: 0, G: 0, I: 0 });
      const o = out.get(k), s = (r.durum || {})[k]; o.ders++; if (s && o[s] != null) o[s]++;
    }
  }
  return out;
}

/** Kısa form kodu (karekoda girer). rnd: 0–1 arası sayı üreten işlev. */
export function newCode(rnd = Math.random) {
  let s = ''; for (let i = 0; i < 6; i++) s += '0123456789abcdefghijklmnopqrstuvwxyz'[Math.floor(rnd() * 36)];
  return s;
}
