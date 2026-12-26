// Gelişim hesapları: öğrencinin ve şubelerin aynı tür sınavlar boyunca gidişi (toplam ve ders netleri).
// Saf hesap; DOM'a ve ağa dokunmaz. Netler yalnızca aynı tür sınavlar arasında karşılaştırılır (examType).
import { averages, examType } from './analiz.js';

const qCount = (s) => s.to - s.from + 1;
/** Ders ancak adı ve soru sayısı aynıysa sınavdan sınava karşılaştırılır. */
const secIndex = (exam, d) => (exam.sections || []).findIndex((s) => s.name === d.ad && qCount(s) === d.soru);
const usable = (rows) => rows.filter((r) => r.ev && r.ev.ok && !r.eslesmedi);

/** Aynı türden, puanlanmış en az bir kâğıdı olan sınavlar; tarih sırasıyla. series: [{ exam, rows }] */
export function sameType(series, tip) {
  return series.filter((s) => examType(s.exam) === tip && usable(s.rows).length)
    .sort((a, b) => String(a.exam.tarih || '').localeCompare(String(b.exam.tarih || '')) || a.exam.id - b.exam.id);
}

/** Karşılaştırılabilir dersler: bu sınavlarda geçen dersler, en son sınavdaki sırayla. [{ ad, soru }] */
export function lessonsOf(list) {
  const out = [];
  for (const s of list.slice().reverse()) for (const x of s.exam.sections || []) if (!out.some((d) => d.ad === x.name && d.soru === qCount(x))) out.push({ ad: x.name, soru: qCount(x) });
  return out;
}

/**
 * Öğrencinin gidişi. st: { no, sinif }. Döner:
 * { noktalar: [{ exam, durum: 'ok' | 'girmedi' | 'puanlanamadi', net, sube, subeN, kurum, kurumN }],
 *   dersler: [{ ad, soru, net: [..], sube: [..] }] } (değer yoksa null).
 * Öğrencinin ilk sınavından önceki sınavlar ve şubesinden kimsenin girmediği sınavlar alınmaz.
 */
export function studentTrend(st, series, tip) {
  const list = sameType(series, tip), rowOf = (s) => s.rows.find((r) => r.no === st.no), inSube = (s) => (st.sinif ? s.rows.filter((r) => r.sinif === st.sinif) : []);
  const first = list.findIndex((s) => { const r = rowOf(s); return r && r.ev.ok; });
  if (first < 0) return { noktalar: [], dersler: [] };
  const rel = list.slice(first).filter((s) => rowOf(s) || usable(inSube(s)).length);
  const noktalar = rel.map((s) => {
    const r = rowOf(s), a = averages(inSube(s)), k = averages(s.rows), ok = !!(r && r.ev.ok);
    return { exam: s.exam, durum: ok ? 'ok' : r ? 'puanlanamadi' : 'girmedi', net: ok ? r.ev.net : null, sube: a.n ? a.net : null, subeN: a.n, kurum: k.n ? k.net : null, kurumN: k.n };
  });
  const dersler = lessonsOf(rel).map((d) => ({
    ...d,
    net: rel.map((s) => { const r = rowOf(s), i = secIndex(s.exam, d); return r && r.ev.ok && i >= 0 && r.ev.secs[i] ? r.ev.secs[i].net : null; }),
    sube: rel.map((s) => { const a = averages(inSube(s)), i = secIndex(s.exam, d); return a.n && i >= 0 ? a.secs[i] ?? null : null; }),
  })).filter((d) => d.net.some((v) => v != null));
  return { noktalar, dersler };
}

/**
 * Öğrencinin özeti: { son, subeFark, degisim, kurumDegisim, n }. Değişim, girdiği ilk ve son sınav arasındadır; kurum
 * ortalamasının aynı iki sınav arasındaki değişimi de verilir (sınavların zorluğu farklıysa net tek başına yanıltır).
 */
export function studentSummary(noktalar) {
  const ok = noktalar.filter((p) => p.net != null); if (!ok.length) return null;
  const a = ok[0], b = ok[ok.length - 1], many = ok.length > 1;
  return { n: ok.length, son: b, subeFark: b.subeN > 1 ? b.net - b.sube : null, degisim: many ? b.net - a.net : null, kurumDegisim: many && a.kurumN > 1 && b.kurumN > 1 ? b.kurum - a.kurum : null };
}

/**
 * Şubelerin gidişi. ders: null (toplam net) ya da { ad, soru }. Döner:
 * { sinavlar: [exam], subeler: [{ ad, v: [ortalama | null], n: [kâğıt sayısı] }], kurum: { v, n } }
 */
export function classTrend(series, tip, ders = null) {
  const list = sameType(series, tip).filter((s) => !ders || secIndex(s.exam, ders) >= 0);
  const line = (pick) => {
    const v = [], n = [];
    for (const s of list) { const a = averages(pick(s.rows)); n.push(a.n); v.push(!a.n ? null : ders ? a.secs[secIndex(s.exam, ders)] ?? null : a.net); }
    return { v, n };
  };
  const names = [...new Set(list.flatMap((s) => usable(s.rows).map((r) => r.sinif || '')))].sort((a, b) => (a === '') - (b === '') || a.localeCompare(b, 'tr', { numeric: true }));
  return { sinavlar: list.map((s) => s.exam), subeler: names.map((ad) => ({ ad, ...line((rows) => rows.filter((r) => (r.sinif || '') === ad)) })), kurum: line((rows) => rows) };
}

/** Son iki dolu değer arasındaki fark (yoksa null). */
export function lastChange(v) {
  const a = v.filter((x) => x != null);
  return a.length > 1 ? a[a.length - 1] - a[a.length - 2] : null;
}

/** Eksen: 0'ı içeren, yuvarlak adımlı aralık. Döner: { lo, hi, ticks }. */
export function axis(values, fixedHi = null) {
  const nums = values.filter((v) => v != null), top = fixedHi ?? Math.max(1, ...nums), low = Math.min(0, ...nums);
  if (fixedHi != null) return { lo: low, hi: fixedHi, ticks: [0, fixedHi] };
  const raw = (top - low) / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = Math.max(1, (mag >= 10 ? [1, 2, 2.5, 5, 10] : [1, 2, 5, 10]).map((m) => m * mag).find((m) => m >= raw - 1e-9));
  const lo = Math.floor(low / step) * step, hi = Math.ceil(top / step) * step, ticks = [];
  for (let t = lo; t <= hi + 1e-9; t += step) ticks.push(Math.round(t * 100) / 100);
  return { lo, hi, ticks };
}
