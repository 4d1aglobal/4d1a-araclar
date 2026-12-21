// Doğruluk testi kiti: test kâğıtlarının beklenen işaretleri ve okuma sonucunun karşılaştırılması.
// Saf hesap; DOM'a ve ağa dokunmaz. Beklenen işaretler kit kodu ve kâğıt sırasından yeniden üretilir,
// böylece karekod yalnızca "kit kodu + kâğıt no" taşır ve kâğıtta başka bilgi gerekmez.
import { rng } from '../form.js';
import { LET } from '../logic.js';

export const KIT_TAG = 'DT'; // karekoddaki sınav kodu: "DT" + 4 haneli kit kodu

/** İşaret türleri: talimattaki adı ve doğru sayılan okuma. */
export const KINDS = {
  tek: 'Normal işaret',
  bos: 'Boş bırakılan',
  soluk: 'Çok hafif işaret',
  yarim: 'Yarım doldurulmuş',
  silinti: 'Silinip değiştirilen',
  cift: 'İki şık işaretli',
};

/** Yeni kit kodu (4 hane, harf ve rakam; karışmasın diye 0/O, 1/I yok). */
export function newKitCode(rand = Math.random) {
  const A = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let s = ''; for (let i = 0; i < 4; i++) s += A[Math.floor(rand() * A.length)];
  return s;
}
const seedOf = (kit, idx) => { let h = 0x811c9dc5; for (const ch of `${kit}|${idx}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h | 0; };

/**
 * Bir test kâğıdının planı. Her kâğıtta işaret türleri aynı oranda bulunur ama yerleri ve şıkları farklıdır.
 * Döner: { kit, idx, n, choices, no (kodlanacak 6 haneli numara), booklet, items: [{ kind, pick, alt }] }
 *   pick: doğru sayılacak şık (cift'te ilk şık), alt: silinti'de silinen, cift'te ikinci şık.
 */
export function plan(kit, idx, n = 40, choices = 5) {
  const R = rng(seedOf(kit, idx));
  const mix = [['bos', 0.10], ['soluk', 0.08], ['yarim', 0.06], ['silinti', 0.08], ['cift', 0.05]];
  const kinds = new Array(n).fill('tek');
  const slots = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
  let p = 0;
  for (const [k, f] of mix) for (let c = Math.max(1, Math.round(n * f)); c > 0 && p < n; c--) kinds[slots[p++]] = k;
  const items = kinds.map((kind) => {
    const pick = Math.floor(R() * choices);
    const alt = (pick + 1 + Math.floor(R() * (choices - 1))) % choices;
    return kind === 'bos' ? { kind, pick: -1, alt: -1 } : { kind, pick, alt: kind === 'silinti' || kind === 'cift' ? alt : -1 };
  });
  let no = ''; for (let i = 0; i < 6; i++) no += Math.floor(R() * 10);
  return { kit, idx, n, choices, no, booklet: R() < 0.5 ? 'A' : 'B', items };
}

/** Talimat metni (kâğıdı dolduracak kişi için). */
export function instruction(it) {
  const L = (k) => LET[k];
  switch (it.kind) {
    case 'bos': return 'boş bırakın';
    case 'soluk': return `${L(it.pick)} · çok hafif, bastırmadan`;
    case 'yarim': return `${L(it.pick)} · yuvarlağın yarısını doldurun`;
    case 'silinti': return `önce ${L(it.alt)}, silgiyle silip ${L(it.pick)}`;
    case 'cift': return `${L(Math.min(it.pick, it.alt))} ve ${L(Math.max(it.pick, it.alt))} · ikisini de`;
    default: return L(it.pick);
  }
}

/**
 * Tek sorunun değerlendirmesi. a: okuyucunun cevabı { pick, st }.
 * Döner: 'dogru' (kendiliğinden doğru), 'kuyruk' (kontrol kuyruğuna düştü, operatör görür), 'hata' (sessiz hata: yanlış ve işaretlenmedi).
 */
export function judge(it, a) {
  const flagged = a.st === 'supheli';
  if (it.kind === 'cift') return a.pick === -2 || a.st === 'cift' ? 'dogru' : flagged ? 'kuyruk' : 'hata';
  if (it.kind === 'bos') return a.pick === -1 && a.st === 'bos' ? 'dogru' : flagged ? 'kuyruk' : 'hata';
  if (a.st === 'cift') return 'kuyruk'; // tek işaret çift okunduysa kuyruğa düşer, sessiz hata değildir
  if (a.pick === it.pick) return flagged ? 'kuyruk' : 'dogru';
  return flagged ? 'kuyruk' : 'hata';
}

/**
 * Okunan kâğıdın planla karşılaştırılması. read: readCanvas sonucu ({ ok, answers, no, booklet, qr }).
 * Döner: { idx, q: [{ i, kind, sonuc, beklenen, okunan }], no: { beklenen, okunan, ok }, booklet: {...} }
 */
export function compare(p, read) {
  const q = p.items.map((it, i) => {
    const a = read.answers[i] || { pick: -1, st: 'bos' };
    return { i, kind: it.kind, sonuc: judge(it, a), beklenen: instruction(it), okunan: a.pick >= 0 ? LET[a.pick] : a.pick === -2 ? 'çift' : 'boş', st: a.st };
  });
  return {
    idx: p.idx, q,
    no: { beklenen: p.no, okunan: read.no || '', ok: (read.no || '') === p.no },
    booklet: { beklenen: p.booklet, okunan: read.booklet || '', ok: read.booklet === p.booklet },
  };
}

/** Bütün kâğıtların özeti: tür başına ve toplam doğru / kuyruk / sessiz hata sayıları. */
export function summarize(results) {
  const by = {}, tot = { n: 0, dogru: 0, kuyruk: 0, hata: 0 };
  for (const k of Object.keys(KINDS)) by[k] = { n: 0, dogru: 0, kuyruk: 0, hata: 0 };
  let noOk = 0, bkOk = 0;
  for (const r of results) {
    for (const x of r.q) { by[x.kind].n++; by[x.kind][x.sonuc]++; tot.n++; tot[x.sonuc]++; }
    if (r.no.ok) noOk++; if (r.booklet.ok) bkOk++;
  }
  const errors = results.flatMap((r) => r.q.filter((x) => x.sonuc === 'hata').map((x) => ({ kagit: r.idx, soru: x.i + 1, tur: KINDS[x.kind], beklenen: x.beklenen, okunan: x.okunan })));
  // kâğıt düzeyi: en az bir sessiz hatası olan kâğıt oranı ve %95 Clopper–Pearson üst sınırı (asıl ürün hedefi bu birimde)
  const hataliKagit = results.filter((r) => r.q.some((x) => x.sonuc === 'hata')).length;
  const kuyrukKagit = results.length ? tot.kuyruk / results.length : 0;
  return { kagit: results.length, tot, by, noOk, bkOk, errors, hataliKagit, kagitUst: cpUpper(hataliKagit, results.length), soruUst: cpUpper(tot.hata, tot.n), kuyrukKagit };
}
/** Binom oranı için %95 tek yanlı değil iki yanlı Clopper–Pearson üst sınırı (x hata, n deneme). İkiye bölme ile. */
export function cpUpper(x, n) {
  if (!n) return null;
  if (x >= n) return 1;
  const cdf = (p) => { let s = 0, t = Math.pow(1 - p, n); for (let k = 0; k <= x; k++) { s += t; t *= (n - k) / (k + 1) * p / (1 - p); } return s; };
  let lo = x / n, hi = 1;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (cdf(m) > 0.025) lo = m; else hi = m; }
  return hi;
}

/* ---------- saha testi: elle sayım tablosuyla karşılaştırma ---------- */

/** Noktalı virgül ya da virgülle ayrılmış metni satırlara böler (tırnaklı hücre, BOM ve CRLF desteklenir). */
export function csvSatirlari(text) {
  const t = String(text || '').replace(/^\uFEFF/, ''), first = t.split(/\r?\n/)[0] || '';
  const sep = (first.match(/;/g) || []).length >= (first.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"') q = true; else if (c === sep) { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}

/** Başlıklı tabloyu { no, kitapcik, cevaplar } satırlarına çevirir. Başlıkta "No" ve "Cevaplar" sütunu aranır. */
export function tabloOku(rows) {
  if (!rows.length) return { satirlar: [], hata: 'Tablo boş.' };
  const h = rows[0].map((x) => String(x).trim().toLocaleLowerCase('tr-TR'));
  const iNo = h.findIndex((x) => x === 'no' || x === 'öğrenci no' || x === 'numara'), iC = h.findIndex((x) => x.startsWith('cevap')), iK = h.findIndex((x) => x.startsWith('kitapçık') || x === 'kitapcik');
  if (iNo < 0 || iC < 0) return { satirlar: [], hata: 'Tabloda "No" ve "Cevaplar" başlıklı sütunlar olmalı.' };
  return { satirlar: rows.slice(1).map((r) => ({ no: String(r[iNo] || '').trim(), kitapcik: iK >= 0 ? String(r[iK] || '').trim().toUpperCase() : '', cevaplar: String(r[iC] == null ? '' : r[iC]) })), hata: '' };
}

/**
 * Elle sayılmış doğru tablo ile panelin sonuç tablosunu karşılaştırır (kuyruk çözüldükten sonraki ürün hatası).
 * Doğru tablodaki cevap dizisi: her soru için bir karakter. A–E şık, "*" iki şık işaretli, "." ya da boşluk boş,
 * "?" belirsiz (hakemin de karar veremediği silik işaret; hangi okuma olursa olsun hata sayılmaz, ayrıca sayılır).
 * Öğrenciler numarayla eşlenir. Döner: kâğıt düzeyinde sessiz hata sayısı ve %95 Clopper–Pearson üst sınırı.
 */
export function sahaKarsilastir(dogru, okunan) {
  const norm = (c) => (c === '.' || c === '-' || c === '_' || c == null || c === '' ? ' ' : String(c).toUpperCase());
  const numarasiz = (no) => !no || no.startsWith('?') || /okunamad/i.test(no);
  const byNo = new Map(); for (const r of okunan) if (!numarasiz(r.no)) byNo.set(r.no, r);
  const sonuc = { kagit: 0, hataliKagit: 0, soru: 0, hata: 0, belirsiz: 0, baskaSik: 0, bosOkunan: 0, kitapcikHata: 0, uzunlukFarki: 0, tekrarNo: 0, hatalar: [], okunmayan: [], fazla: [] };
  const gorulen = new Set(), dogruNo = new Set();
  for (const d of dogru) {
    if (!d.no) continue;
    // doğru tabloda aynı numara iki kez: ikincisi sayılmaz (payda şişmesin), uyarı olarak sayılır
    if (dogruNo.has(d.no)) { sonuc.tekrarNo++; continue; }
    dogruNo.add(d.no);
    const r = byNo.get(d.no); if (!r) { sonuc.okunmayan.push(d.no); continue; }
    gorulen.add(d.no); sonuc.kagit++;
    if (d.kitapcik && d.kitapcik !== String(r.kitapcik || '').toUpperCase()) sonuc.kitapcikHata++;
    let hataVar = !!(d.kitapcik && d.kitapcik !== String(r.kitapcik || '').toUpperCase());
    // iki dizi farklı uzunluktaysa uzun olanın sonuna kadar karşılaştırılır (eksik taraf boş sayılır): el tablosu kısa
    // kaldığında son sorulardaki hayalet işaretler kaçmasın
    if (d.cevaplar.length !== String(r.cevaplar || '').length) sonuc.uzunlukFarki++;
    for (let i = 0; i < Math.max(d.cevaplar.length, String(r.cevaplar || '').length); i++) {
      const b = norm(d.cevaplar[i]), o = norm(r.cevaplar[i]);
      sonuc.soru++;
      if (b === '?') { sonuc.belirsiz++; continue; }
      if (b === o) continue;
      sonuc.hata++; hataVar = true;
      if ('ABCDE'.includes(b) && 'ABCDE'.includes(o)) sonuc.baskaSik++;
      if (b !== ' ' && o === ' ') sonuc.bosOkunan++;
      sonuc.hatalar.push({ no: d.no, soru: i + 1, beklenen: b === ' ' ? 'boş' : b, okunan: o === ' ' ? 'boş' : o });
    }
    if (hataVar) sonuc.hataliKagit++;
  }
  for (const r of okunan) if (!numarasiz(r.no) && !gorulen.has(r.no)) sonuc.fazla.push(r.no);
  sonuc.numarasiz = okunan.filter((r) => numarasiz(r.no)).length;
  sonuc.kagitUst = cpUpper(sonuc.hataliKagit, sonuc.kagit);
  // kimlik: doğru tablodaki kâğıtların kaçı kendi numarasıyla okundu. Okunmayan, fazla ya da numarasız kâğıt varken
  // doğruluk hedefi "tuttu" denmez; önce bu kâğıtlar elle eşlenip karşılaştırmaya katılmalıdır.
  sonuc.numaraDogru = dogruNo.size ? sonuc.kagit / dogruNo.size : null;
  sonuc.eslesmeEksik = sonuc.okunmayan.length + sonuc.fazla.length + sonuc.numarasiz + sonuc.tekrarNo + sonuc.uzunlukFarki;
  return sonuc;
}
