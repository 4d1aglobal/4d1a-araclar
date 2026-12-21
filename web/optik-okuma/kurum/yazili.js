// Yazılı (açık uçlu) sorular: öğretmenin verdiği puanlar test bölümüyle birleştirilir.
// Saf hesap; DOM'a ve ağa dokunmaz.

/** "1. soru: 10" ya da "Problem 20" satırlarını okur. Döner: { list:[{ ad, max }], errors } */
export function parseOpen(text) {
  const list = [], errors = [];
  String(text || '').split(/\r?\n/).forEach((line, i) => {
    const t = line.trim(); if (!t) return;
    const m = /^(.+?)\s*[:;\t]?\s+(\d+(?:[.,]\d+)?)$/.exec(t) || /^(.+?)\s*[:;\t]\s*(\d+(?:[.,]\d+)?)$/.exec(t);
    if (!m) { errors.push(`${i + 1}. satır anlaşılamadı: "${t}". Örnek: "1. soru: 10".`); return; }
    const max = parseFloat(m[2].replace(',', '.'));
    if (!(max > 0) || max > 100) { errors.push(`${m[1].trim()}: tam puan 0 ile 100 arasında olmalı.`); return; }
    list.push({ ad: m[1].trim(), max });
  });
  if (list.length > 30) errors.push('En çok 30 açık uçlu soru tanımlanabilir.');
  return { list: list.slice(0, 30), errors };
}

/** Puan hücresini sayıya çevirir: boş → null, "7,5" → 7.5; tam puanı aşan ya da eksi değer hata. */
export function cellPoint(v, max) {
  if (v == null) return { v: null };
  const s = String(v).trim().replace(',', '.'); if (s === '') return { v: null };
  const x = Number(s);
  if (!Number.isFinite(x)) return { v: null, err: `"${v}" sayı değil` };
  if (x < 0 || x > max) return { v: null, err: `${x} puan 0–${max} aralığında değil` };
  return { v: Math.round(x * 100) / 100 };
}

/** Test bölümünün tam puanı: girilmediyse 100 − yazılı toplamı. */
export const testMaxOf = (ex) => {
  const w = (ex.yazili || []).reduce((t, q) => t + q.max, 0);
  return ex.testMax != null && ex.testMax !== '' ? Number(ex.testMax) : Math.max(0, 100 - w);
};

/**
 * Öğrencinin birleşik puanı. ev: optik değerlendirme (net, ok), pts: [puan|null] yazılı sorular.
 * Test puanı = max(0, net) / puanlanan soru sayısı × test tam puanı (değerlendirme dışı sorular tam puanı düşürmez).
 * Döner: { test, yazili, toplam, eksik (puanı girilmemiş yazılı soru sayısı) }
 */
export function combined(ex, ev, pts) {
  const tm = testMaxOf(ex), list = ex.yazili || [];
  const cnt = ev && ev.ok ? ev.cnt ?? ex.n : 0, test = cnt ? Math.max(0, ev.net) / cnt * tm : null;
  let y = 0, eksik = 0; list.forEach((_, i) => { const p = pts && pts[i]; if (p == null) eksik++; else y += p; });
  const yazili = list.length ? y : null;
  return { test, yazili, toplam: (test ?? 0) + (yazili ?? 0), eksik };
}

/**
 * Excel satırlarından puanlar: başlıkta "No" ve soru adları (ya da "1", "S1" gibi sırayla).
 * Döner: { puan: { no: [..] }, count, errors }
 */
export function pointsFromRows(rows, ex) {
  const list = ex.yazili || [], errors = [], puan = {};
  if (!rows.length) return { puan, count: 0, errors: ['Dosya boş.'] };
  const norm = (s) => String(s ?? '').toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ').trim();
  const head = rows[0].map(norm), noCol = head.findIndex((h) => /^(öğrenci )?no$|^numara$|^öğrenci numarası$/.test(h));
  if (noCol < 0) return { puan, count: 0, errors: ['Başlık satırında "No" sütunu bulunamadı.'] };
  const cols = list.map((q, i) => { let c = head.indexOf(norm(q.ad)); if (c < 0) c = head.findIndex((h) => h === String(i + 1) || h === `s${i + 1}` || h === `${i + 1}. soru`); return c; });
  const miss = list.filter((_, i) => cols[i] < 0).map((q) => q.ad);
  if (miss.length) errors.push(`Dosyada şu soruların sütunu yok: ${miss.join(', ')}.`);
  let count = 0;
  rows.slice(1).forEach((r, ri) => {
    const no = String(r[noCol] ?? '').trim(); if (!no) return;
    const p = list.map((q, i) => { if (cols[i] < 0) return null; const c = cellPoint(r[cols[i]], q.max); if (c.err) errors.push(`${ri + 2}. satır, ${q.ad}: ${c.err}.`); return c.v; });
    puan[no] = p; count++;
  });
  return { puan, count, errors };
}
