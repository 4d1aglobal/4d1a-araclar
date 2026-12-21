// Sonuç hesapları ve analizler: puanlama, sıralama, soru analizi, kazanım analizi, gelişim.
// Saf hesap; DOM'a ve ağa dokunmaz.
import { score, LET } from '../logic.js';
import { scoreOf } from './sablon.js';
import { answersToA } from './kitapcik.js';

/** Kayıtlı cevap dizgisi ↔ okuyucu cevap listesi. Dizgide: A–E şık, boşluk boş, * çift/geçersiz. */
export const ansToStr = (answers) => answers.map((a) => (a.pick >= 0 ? LET[a.pick] : a.pick === -2 ? '*' : ' ')).join('');
export const strToAns = (s) => Array.from(String(s || '')).map((ch) => ({ pick: ch === '*' ? -2 : LET.indexOf(ch) }));

/** Kâğıdın puanlanacağı anahtar (kitapçıklı sınavda kâğıttaki türe göre). */
export function keyOf(exam, r) {
  if (!exam.booklet) return personalKey(exam, 'A', r);
  const ok = (exam.books === 4 ? 'ABCD' : 'AB').includes(r.booklet || 'x') && r.booklet;
  return ok ? personalKey(exam, r.booklet, r) : '';
}
/**
 * Öğrencinin kâğıdına göre anahtar: birden çok cevabın doğru kabul edildiği sorularda öğrenci kabul edilen
 * şıklardan birini işaretlediyse anahtarda o şık yer alır. Böylece net, karne, döküm ve yanlış defteri aynı sonucu verir.
 */
function personalKey(exam, L, r) {
  const key = effKey(exam, L), alt = exam.alt && exam.alt[L];
  if (!alt || !r || !r.answers) return key;
  const a = key.split(''), ans = String(r.answers);
  for (const q in alt) { const i = q - 1, ch = ans[i]; if (i < a.length && LET.includes(a[i]) && ch && LET.includes(ch) && alt[q].includes(ch)) a[i] = ch; }
  return a.join('');
}
/** Kabul edilen ikinci (üçüncü…) cevabı işaretlemiş kâğıtta o şıkkı anahtar şıkkına çevirir (soru analizleri için). */
export function normAlt(exam, L, answers) {
  const alt = exam.alt && exam.alt[L]; if (!alt) return answers;
  const key = effKey(exam, L), a = String(answers || '').split('');
  for (const q in alt) { const i = q - 1; if (LET.includes(key[i] || '-') && a[i] && LET.includes(a[i]) && alt[q].includes(a[i])) a[i] = key[i]; }
  return a.join('');
}
/**
 * Birden çok cevabın doğru kabul edildiği sorular. Metin: "12=AC, 30=BD" (kitapçıksız ya da A kitapçığı),
 * kitapçıklı sınavda ayrıca "B: 7=AC" satırları. Döner: { map: { A: { 12: 'AC' } }, errors }.
 * Anahtardaki şık her zaman doğrudur; burada yazılanlar ona eklenir.
 */
export function parseAlt(text, n, books = 0, choices = 5) {
  const map = {}, errors = [], allowed = books === 4 ? 'ABCD' : books ? 'AB' : 'A', lets = LET.slice(0, choices);
  String(text || '').split(/\n|;/).forEach((line) => {
    const t = line.trim(); if (!t) return;
    const m = /^([A-Da-d])\s*[:)]\s*(.*)$/.exec(t);
    const L = m ? m[1].toUpperCase() : 'A', rest = m ? m[2] : t;
    if (!allowed.includes(L)) { errors.push(`${L} kitapçığı bu sınavda yok.`); return; }
    for (const part of rest.split(/\s*,\s*/).filter(Boolean)) {
      const r = /^(\d+)\s*[=:]?\s*([A-Ea-e](?:\s*[\/&+]?\s*[A-Ea-e])+)$/.exec(part.trim());
      if (!r) { errors.push(`"${part}" anlaşılmadı; "12=AC" biçiminde yazın.`); continue; }
      const q = +r[1], ls = [...new Set(r[2].toUpperCase().replace(/[^A-E]/g, ''))].join('');
      if (q < 1 || q > n) { errors.push(`${q}: soru numarası 1–${n} arasında olmalı.`); continue; }
      if ([...ls].some((c) => !lets.includes(c))) { errors.push(`${q}: şıklar ${lets[0]}–${lets[lets.length - 1]} arasında olmalı.`); continue; }
      (map[L] = map[L] || {})[q] = ls;
    }
  });
  return { map, errors };
}

/**
 * İptal edilen sorular. Metin: "5, 12" (kitapçıksız ya da A kitapçığı), kitapçıklı sınavda ayrıca "B: 7, 30" satırları.
 * Aralık yazılabilir: "5-7". Döner: { map: { A:[5,12], B:[7,30] } (1'den başlar), errors }.
 */
export function parseCancelled(text, n, books = 0) {
  const map = {}, errors = [], allowed = books === 4 ? 'ABCD' : books ? 'AB' : 'A';
  String(text || '').split(/\n|;/).forEach((line) => {
    const t = line.trim(); if (!t) return;
    const m = /^([A-Da-d])\s*[:)]\s*(.*)$/.exec(t);
    const L = m ? m[1].toUpperCase() : 'A', rest = m ? m[2] : t;
    if (!allowed.includes(L)) { errors.push(`${L} kitapçığı bu sınavda yok.`); return; }
    for (const part of rest.split(/[\s,]+/).filter(Boolean)) {
      const r = /^(\d+)(?:-(\d+))?$/.exec(part);
      if (!r) { errors.push(`"${part}" soru numarası değil.`); continue; }
      const a = +r[1], b = r[2] ? +r[2] : a;
      if (a < 1 || b > n || b < a) { errors.push(`${part}: soru numarası 1–${n} arasında olmalı.`); continue; }
      for (let q = a; q <= b; q++) { (map[L] = map[L] || []); if (!map[L].includes(q)) map[L].push(q); }
    }
  });
  for (const L in map) map[L].sort((x, y) => x - y);
  return { map, errors };
}
/**
 * Kitapçıkta iptal edilen soru numaraları. Kitapçıklar panelde hazırlandıysa (exam.sira) A kitapçığında iptal edilen
 * soru diğer kitapçıklarda kendi sırasıyla kendiliğinden iptal olur; elle yazılan "B: 7" satırları da eklenir.
 */
export function iptalOf(exam, L) {
  const own = (exam.iptal && exam.iptal[L]) || [], A = (exam.iptal && exam.iptal.A) || [], sira = exam.sira && exam.sira[L];
  if (L === 'A' || !sira || !A.length) return own;
  const set = new Set(own);
  sira.q.forEach((qa, i) => { if (A.includes(qa + 1)) set.add(i + 1); });
  return [...set].sort((x, y) => x - y);
}
/** Kitapçığın puanlamada kullanılan anahtarı: iptal edilen sorular "-" olur (asıl anahtar değişmez). */
export function effKey(exam, L) {
  const key = String(exam[`key${L}`] || ''), iptal = iptalOf(exam, L);
  if (!iptal.length) return key;
  const a = key.split(''); for (const q of iptal) if (q - 1 < a.length) a[q - 1] = '-';
  return a.join('');
}
/** İptal kuralına göre puanlama: 'dogru' ise iptal edilen sorular herkese doğru sayılır, değilse değerlendirme dışı kalır. */
function scoreRule(ans, key, penalty, rule) {
  const t = score(ans, key, penalty);
  if (rule !== 'dogru') return t;
  let k = 0; for (let i = 0; i < ans.length; i++) if (key[i] === '-') k++;
  if (!k) return t;
  const D = t.D + k, cnt = t.cnt + k, net = penalty ? D - t.Y / penalty : D;
  return { ...t, D, cnt, net, puan: cnt ? Math.max(0, net) / cnt * 100 : 0 };
}
/** Sınavın kitapçık sayısı: 0 (yok), 2 (A–B) ya da 4 (A–D). */
export const bookCount = (exam) => (exam && exam.booklet ? (exam.books === 4 ? 4 : 2) : 0);
/** Form çiziminde kullanılan kitapçık seçeneği. */
export const bookletOpt = (exam) => (exam && exam.booklet ? (exam.books === 4 ? 4 : true) : false);

/** Tek sonucun değerlendirmesi. P: puan türü parametreleri (yoksa puan hesaplanmaz). */
export function evaluate(exam, r, P) {
  const key = keyOf(exam, r), ans = strToAns(r.answers);
  if (!key) return { ok: false, D: 0, Y: 0, B: 0, net: 0, yuzde: 0, secs: [], puan: null };
  const rule = exam.iptalKural, t = scoreRule(ans, key, exam.penalty, rule);
  const secs = (exam.sections || []).length ? exam.sections.map((sec) => scoreRule(ans.slice(sec.from - 1, sec.to), key.slice(sec.from - 1, sec.to), exam.penalty, rule)).map((x, i) => ({ ...x, name: exam.sections[i].name, code: exam.sections[i].code || '' })) : [];
  // MEB ve ÖSYM uygulaması (rule 'olcekle'): iptal edilen soru değerlendirme dışı kalır, testin kalan sorularının değeri
  // yeniden hesaplanır. Puana giren net, testin soru sayısı / geçerli soru sayısı oranıyla ölçeklenir.
  const nets = {};
  secs.forEach((x, i) => {
    if (!x.code) return;
    const sec = exam.sections[i], ks = key.slice(sec.from - 1, sec.to), tot = sec.to - sec.from + 1, gec = ks.split('').filter((c) => LET.includes(c)).length; // anahtarı boş ya da eksik soru da iptal gibi ölçeklenir
    const f = rule === 'olcekle' && gec > 0 && gec < tot ? tot / gec : 1;
    x.netPuan = x.net * f; nets[x.code] = (nets[x.code] || 0) + x.net * f;
  });
  const puan = exam.scoreType && P ? scoreOf(exam.scoreType, nets, P) : null;
  return { ok: true, D: t.D, Y: t.Y, B: t.B, net: t.net, yuzde: t.puan, secs, puan, kitapcikUyari: kitapcikSupheli(exam, r, t, ans) };
}

/**
 * Yanlış kitapçık kodlaması şüphesi: kâğıt başka bir kitapçığın anahtarıyla belirgin biçimde daha çok doğru veriyorsa
 * o kitapçığın harfini döndürür ('' şüphe yok). Ölçüt: fark en az 5 doğru ve geçerli soruların en az %15'i,
 * ayrıca öğrencinin kendi kitapçığındaki doğru oranı %50'nin altında (gerçekten iyi bir öğrencide yanlış alarm olmasın).
 */
export function kitapcikSupheli(exam, r, own, ans) {
  if (!exam.booklet || !r.booklet || r.kitapcikOnay) return '';
  let best = '', bestD = own.D;
  for (const L of (exam.books === 4 ? 'ABCD' : 'AB')) {
    if (L === r.booklet) continue;
    const k = personalKey(exam, L, r); if (!k) continue;
    const t = score(ans, k, exam.penalty);
    if (t.D > bestD) { bestD = t.D; best = L; }
  }
  const gec = own.cnt || 0;
  return best && bestD - own.D >= Math.max(5, 0.15 * gec) && own.D < 0.5 * gec ? best : '';
}

/** Sıralama: aynı değere aynı sıra (1, 2, 2, 4). by: 'puan' ya da 'net'. Şube sırası da eklenir. */
export function rank(rows, by = 'net') {
  const val = (x) => (by === 'puan' && x.ev.puan != null ? x.ev.puan : x.ev.net);
  const assign = (list, field) => {
    // numarası okunamamış (eşleşmemiş) kâğıt sıralamaya girmez: kimin olduğu belli değil, başkasının sırasını düşürmesin
    const s = list.filter((x) => x.ev.ok && !x.eslesmedi).sort((a, b) => val(b) - val(a));
    s.forEach((x, i) => { x[field] = i > 0 && Math.abs(val(x) - val(s[i - 1])) < 1e-9 ? s[i - 1][field] : i + 1; });
    return s.length;
  };
  const total = assign(rows, 'sira');
  const groups = new Map();
  rows.forEach((x) => { const g = x.sinif || '—'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(x); });
  for (const [, list] of groups) { const n = assign(list, 'subeSira'); list.forEach((x) => { x.subeN = n; }); }
  rows.forEach((x) => { x.kurumN = total; });
  return rows;
}

const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
/** Grup ortalamaları: genel ve ders netleri. */
export function averages(rows) {
  const ok = rows.filter((x) => x.ev.ok);
  const secN = ok.length ? ok[0].ev.secs.length : 0, secs = [];
  for (let i = 0; i < secN; i++) secs.push(avg(ok.map((x) => x.ev.secs[i].net)));
  const puanlar = ok.map((x) => x.ev.puan).filter((p) => p != null);
  return { n: ok.length, net: avg(ok.map((x) => x.ev.net)), secs, puan: puanlar.length ? avg(puanlar) : null, max: ok.length ? Math.max(...ok.map((x) => x.ev.net)) : 0 };
}

/**
 * Soru ve kazanım analizine girecek kâğıtlar, cevapları A kitapçığı sırasında. Kitapçık hazırlayıcıyla üretilen
 * sınavda (exam.sira) bütün kitapçıklar A sırasına çevrilir; elle girilmiş kitapçıklarda yalnızca A kâğıtları kullanılır.
 */
export function rowsInA(exam, rows) {
  return rows.filter((x) => x.ev.ok).map((x) => {
    const L = exam.booklet ? x.booklet : 'A', own = exam.alt ? normAlt(exam, L, x.answers) : x.answers;
    if (!exam.booklet || x.booklet === 'A') return own === x.answers ? x : { ...x, answers: own };
    const a = answersToA(exam.sira && exam.sira[x.booklet], own || '', exam.n);
    return a == null ? null : { ...x, answers: a };
  }).filter(Boolean);
}
/**
 * Soru analizi. Kitapçıklı sınavda yalnızca A kitapçığı (ve türü boş olmayan) kâğıtlar katılır, çünkü B'de soru sırası farklıdır.
 * Döner: her soru için { q, key, dogru (oran), dagilim: {A:..,E:..,bos,gecersiz}, ayirt (üst %27 − alt %27 doğru oranı),
 * rpb (nokta çift serili: soru ile sınavın geri kalanı arasındaki korelasyon), ustCeldirici (üst grupta doğru şıktan çok
 * seçilen yanlış şık, yoksa ''), zorluk }.
 */
export function itemAnalysis(exam, rows) {
  const use = rowsInA(exam, rows);
  const key = effKey(exam, 'A'), n = exam.n, out = [];
  if (!use.length) return out;
  const right = (x, q) => x.answers[q] === key[q];
  // üst/alt grup ve korelasyon aynı ölçüte dayanır: geçerli sorulardaki doğru sayısı (cezasız; iptal kuralından bağımsız).
  // Eşit toplamlılar numara sırasıyla dizilir (okuma sırasına bağlı keyfî grup ataması olmasın).
  const totals = use.map((x) => { let t = 0; for (let q = 0; q < n; q++) if (LET.includes(key[q] || '-') && right(x, q)) t++; return t; });
  const idx = use.map((_, i) => i).sort((a, b) => totals[b] - totals[a] || String(use[a].no).localeCompare(String(use[b].no), 'tr', { numeric: true }));
  const sorted = idx.map((i) => use[i]), k = Math.max(1, Math.round(sorted.length * 0.27));
  const top = sorted.slice(0, k), bot = sorted.slice(-k);
  for (let q = 0; q < n; q++) {
    if (!LET.includes(key[q] || '-')) { out.push({ q, key: '-', iptal: true }); continue; }
    const d = { bos: 0, gecersiz: 0 }; for (const ch of LET.slice(0, exam.choices)) d[ch] = 0;
    use.forEach((x) => { const a = x.answers[q] || ' '; if (a === ' ') d.bos++; else if (a === '*') d.gecersiz++; else d[a] = (d[a] || 0) + 1; });
    const dogru = (d[key[q]] || 0) / use.length;
    const ayirt = top.filter((x) => right(x, q)).length / top.length - bot.filter((x) => right(x, q)).length / bot.length;
    const item = use.map((x) => (right(x, q) ? 1 : 0)), rest = totals.map((t, i) => t - item[i]);
    const tc = {}; top.forEach((x) => { const a = x.answers[q] || ' '; if (LET.includes(a)) tc[a] = (tc[a] || 0) + 1; });
    const ust = Object.entries(tc).filter(([ch]) => ch !== key[q]).sort((a, b) => b[1] - a[1])[0];
    // çeldirici analizi: her yanlış şık için üst ve alt grupta seçilme oranı farkı (iyi çeldiricide negatif) ve
    // %5'ten az seçilen "işlevsiz" çeldirici
    const celdirici = {};
    for (const ch of LET.slice(0, exam.choices)) {
      if (ch === key[q]) continue;
      const u = top.filter((x) => x.answers[q] === ch).length / top.length, a = bot.filter((x) => x.answers[q] === ch).length / bot.length;
      celdirici[ch] = { fark: u - a, oran: (d[ch] || 0) / use.length, islevsiz: (d[ch] || 0) / use.length < 0.05 };
    }
    out.push({ q, key: key[q], dogru, dagilim: d, ayirt, rpb: corr(item, rest), ustCeldirici: ust && ust[1] > (tc[key[q]] || 0) ? ust[0] : '', celdirici, zorluk: dogru >= 0.8 ? 'kolay' : dogru >= 0.4 ? 'orta' : 'zor', n: use.length });
  }
  return out;
}
/** Pearson korelasyonu; değişkenlerden biri sabitse null. */
function corr(a, b) {
  const n = a.length; if (n < 3) return null;
  const ma = avg(a), mb = avg(b); let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y; }
  return saa && sbb ? sab / Math.sqrt(saa * sbb) : null;
}
/**
 * Sınavın bütün ölçüleri (doğru sayısı üzerinden; iptal edilen sorular dışarıda):
 * { n (kâğıt), k (soru), ort, ss (standart sapma), kr20 (güvenirlik), sem (ölçme standart hatası, soru cinsinden), yorum }.
 * KR-20 en az 5 kâğıt ve 5 soru ister; daha azında null döner.
 */
export function testStats(exam, rows) {
  const use = rowsInA(exam, rows), key = effKey(exam, 'A');
  const qs = []; for (let q = 0; q < exam.n; q++) if (LET.includes(key[q] || '-')) qs.push(q);
  const N = use.length, K = qs.length;
  if (N < 5 || K < 5) return { n: N, k: K, ort: null, ss: null, kr20: null, sem: null, yorum: '', ga: null, dersler: [], fark: null };
  const tot = use.map((x) => qs.filter((q) => x.answers[q] === key[q]).length), ort = avg(tot);
  const vr = tot.reduce((s, t) => s + (t - ort) * (t - ort), 0) / N, ss = Math.sqrt(vr);
  let pq = 0; for (const q of qs) { const p = use.filter((x) => x.answers[q] === key[q]).length / N; pq += p * (1 - p); }
  const kr20 = vr > 0 ? (K / (K - 1)) * (1 - pq / vr) : null;
  const sem = kr20 != null ? ss * Math.sqrt(Math.max(0, 1 - kr20)) : null;
  const yorum = kr20 == null ? '' : kr20 >= 0.9 ? 'çok iyi' : kr20 >= 0.8 ? 'iyi' : kr20 >= 0.7 ? 'kabul edilebilir' : kr20 >= 0.5 ? 'zayıf' : 'düşük';
  // Feldt (1965) %95 güven aralığı: (1−α) F dağılımıyla; F yüzdelikleri Wilson–Hilferty yaklaşımıyla
  const ga = kr20 != null ? feldtCI(kr20, N, K) : null;
  // ders (test) başına KR-20: bileşik sınavda tek katsayı güvenirliği olduğundan düşük gösterebilir
  const dersler = (exam.sections || []).map((sec) => {
    const qq = qs.filter((q) => q >= sec.from - 1 && q < sec.to), k2 = qq.length;
    if (k2 < 5) return { ad: sec.name, k: k2, kr20: null };
    const t2 = use.map((x) => qq.filter((q) => x.answers[q] === key[q]).length), o2 = avg(t2), v2 = t2.reduce((s, t) => s + (t - o2) ** 2, 0) / N;
    let pq2 = 0; for (const q of qq) { const p = use.filter((x) => x.answers[q] === key[q]).length / N; pq2 += p * (1 - p); }
    return { ad: sec.name, k: k2, kr20: v2 > 0 ? (k2 / (k2 - 1)) * (1 - pq2 / v2) : null };
  });
  return { n: N, k: K, ort, ss, kr20, sem, yorum, ga, dersler, fark: sem != null ? 1.96 * Math.SQRT2 * sem : null };
}
/** Standart normal yüzdeliği (Acklam yaklaşımı, |hata| < 1e-9). */
function zq(p) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const q = p < 0.5 ? p : 1 - p, t = Math.sqrt(-2 * Math.log(q));
  let x;
  if (q > 0.02425) { const r = (p - 0.5) * (p - 0.5); x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * (p - 0.5) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); return x; }
  x = (((((c[0] * t + c[1]) * t + c[2]) * t + c[3]) * t + c[4]) * t + c[5]) / ((((d[0] * t + d[1]) * t + d[2]) * t + d[3]) * t + 1);
  return p < 0.5 ? x : -x;
}
/** F(d1, d2) dağılımının p yüzdeliği (Wilson–Hilferty; d1, d2 büyük olduğunda iyi). */
function fq(p, d1, d2) {
  const z = zq(p), a = 2 / (9 * d1), b = 2 / (9 * d2);
  const num = (1 - b) * (1 - a) + z * Math.sqrt((1 - b) ** 2 * a + (1 - a) ** 2 * b - z * z * a * b), den = (1 - b) ** 2 - z * z * b;
  return den > 0 ? Math.pow(num / den, 3) : Infinity;
}
/** KR-20/Cronbach alfa için Feldt %95 güven aralığı: [alt, üst]. N: kişi, K: soru. */
export function feldtCI(alpha, N, K) {
  const d1 = N - 1, d2 = (N - 1) * (K - 1);
  const lo = 1 - (1 - alpha) * fq(0.975, d1, d2), hi = 1 - (1 - alpha) * fq(0.025, d1, d2);
  return [Math.max(-1, lo), Math.min(1, hi)];
}

/**
 * Kazanım analizi. exam.kazanim: soru sırasına göre kazanım kodları dizisi ('' kazanımsız).
 * Döner: [{ kod, sorular:[q..], basari (kurum oranı), ogrenci: Map(no → oran) }]
 */
export function outcomeAnalysis(exam, rows) {
  const codes = exam.kazanim || [], map = new Map();
  codes.forEach((c, q) => { c = String(c || '').trim(); if (!c) return; if (!map.has(c)) map.set(c, []); map.get(c).push(q); });
  const use = rowsInA(exam, rows), key = effKey(exam, 'A');
  const out = [];
  for (const [kod, qs] of map) {
    const valid = qs.filter((q) => LET.includes(key[q] || '-'));
    const per = new Map(); let tot = 0;
    use.forEach((x) => { const r = valid.length ? valid.filter((q) => x.answers[q] === key[q]).length / valid.length : 0; per.set(x.no, r); tot += r; });
    out.push({ kod, sorular: qs, gecerli: valid.length, basari: use.length ? tot / use.length : 0, ogrenci: per });
  }
  return out.sort((a, b) => a.basari - b.basari);
}

/** "1-5: T.8.1.1" ya da her satıra bir kod (soru sırasıyla) biçimindeki metni kazanım dizisine çevirir. */
export function parseOutcomes(text, n) {
  const out = new Array(n).fill(''), errors = [];
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const ranged = lines.some((l) => /^\d+\s*(-\s*\d+)?\s*[:;\t]/.test(l));
  if (!ranged) { lines.slice(0, n).forEach((l, i) => { out[i] = l; }); return { list: out, errors }; }
  lines.forEach((l, i) => {
    const m = /^(\d+)\s*(?:-\s*(\d+))?\s*[:;\t]\s*(.+)$/.exec(l);
    if (!m) { errors.push(`${i + 1}. satır anlaşılamadı: "${l}".`); return; }
    const a = +m[1], b = m[2] ? +m[2] : a;
    if (a < 1 || b > n || a > b) { errors.push(`${i + 1}. satırdaki aralık 1–${n} dışında.`); return; }
    for (let q = a; q <= b; q++) out[q - 1] = m[3].trim();
  });
  return { list: out, errors };
}

/** Öğrencinin sınavlar boyunca gelişimi: [{ examId, ad, tarih, net, puan, sira, kurumN }] tarih sırasıyla. */
export function progressOf(no, examRows) {
  const out = [];
  for (const { exam, rows } of examRows) {
    const x = rows.find((r) => r.no === no); if (!x || !x.ev.ok) continue;
    out.push({ examId: exam.id, ad: exam.ad, tarih: exam.tarih || '', net: x.ev.net, puan: x.ev.puan, sira: x.sira, kurumN: x.kurumN, secs: x.ev.secs });
  }
  return out.sort((a, b) => String(a.tarih).localeCompare(String(b.tarih)));
}

/** Öğrenci listesi dosyasından (CSV/Excel satırları) öğrenci kayıtları çıkarır. rows: dizi dizisi (ilk satır başlık olabilir). */
export function studentsFromRows(rows) {
  const norm = (s) => String(s ?? '').trim();
  const low = (s) => norm(s).toLocaleLowerCase('tr-TR');
  let head = rows[0] || [], start = 1;
  let iNo = head.findIndex((h) => /^(öğrenci )?(no|numara|okul no|öğrenci numarası)$/.test(low(h)));
  let iAd = head.findIndex((h) => /ad|isim/.test(low(h)) && !/veli/.test(low(h)));
  let iSinif = head.findIndex((h) => /sınıf|şube|sinif|sube/.test(low(h)));
  let iTel = head.findIndex((h) => /veli|telefon|tel/.test(low(h)));
  let iDip = head.findIndex((h) => /diploma|obp/.test(low(h)));
  const iYer = head.findIndex((h) => /yerleş|yerles/.test(low(h)));
  if (iNo < 0 && iAd < 0) { iNo = 0; iAd = 1; iSinif = 2; iTel = 3; iDip = -1; start = 0; }
  const out = [], errors = [];
  for (let i = start; i < rows.length; i++) {
    const r = rows[i]; if (!r || r.every((c) => !norm(c))) continue;
    const no = norm(r[iNo]).replace(/\.0$/, ''), ad = norm(r[iAd]);
    if (!/^\d{1,6}$/.test(no)) { errors.push(`${i + 1}. satır: öğrenci numarası 1–6 haneli bir sayı olmalı ("${no}").`); continue; }
    if (!ad) { errors.push(`${i + 1}. satır: ad soyad boş.`); continue; }
    const rec = { no, ad, sinif: iSinif >= 0 ? norm(r[iSinif]) : '', veliTel: iTel >= 0 ? norm(r[iTel]) : '' };
    if (iDip >= 0 && norm(r[iDip])) {
      const d = parseDiploma(r[iDip]);
      if (d == null) errors.push(`${i + 1}. satır: diploma notu 0–100 arası bir sayı olmalı ("${norm(r[iDip])}"); öğrenci notsuz alındı.`); else rec.diploma = d;
    }
    if (iYer >= 0 && norm(r[iYer])) rec.yerlesmis = /^(evet|e|var|1|x|✓|true|yerleşti)$/i.test(low(r[iYer]));
    out.push(rec);
  }
  return { list: out, errors };
}

/** Diploma notu: "84,25" ya da 84.25 → 84.25; 0–100 dışı ya da sayı değilse null. 100'lük sisteme göre. */
export function parseDiploma(v) {
  if (v == null || v === '') return null;
  const x = typeof v === 'number' ? v : Number(String(v).trim().replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(x) && x >= 0 && x <= 100 ? Math.round(x * 1000) / 1000 : null;
}

/** Cevap anahtarı dosyasından (CSV/Excel) anahtar dizgisi: tek hücrede "ABCD…" ya da her satırda soru-cevap. */
export function keyFromRows(rows) {
  const cells = rows.flat().map((c) => String(c ?? '').trim().toLocaleUpperCase('tr-TR')).filter(Boolean);
  const long = cells.find((c) => /^[A-E-]{5,}$/.test(c.replace(/\s/g, '')));
  if (long) return long.replace(/\s/g, '');
  let key = '';
  for (const r of rows) {
    const a = String(r[0] ?? '').trim(), b = String(r[1] ?? '').trim().toLocaleUpperCase('tr-TR');
    if (/^\d+$/.test(a) && /^[A-E-]?$/.test(b)) key = key.padEnd(+a - 1, '-').slice(0, +a - 1) + (b || '-');
    else if (/^[A-E-]$/.test(a.toLocaleUpperCase('tr-TR')) && r.length === 1) key += a.toLocaleUpperCase('tr-TR');
  }
  return key;
}

/**
 * İki cevap dizgisinin aynı kâğıda ait olma oranı: en az birinde işaret bulunan sorulardan kaçında aynı cevap var.
 * Aynı kâğıdın yeniden taranması ~1 verir; aynı numarayı kodlamış iki farklı öğrenci genellikle 0,6'nın altında kalır.
 */
export function sameSheet(a, b) {
  a = String(a || ''); b = String(b || '');
  let both = 0, eq = 0;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || ' ', y = b[i] || ' ';
    if (x === ' ' && y === ' ') continue;
    both++; if (x === y) eq++;
  }
  return both ? eq / both : 1;
}
/** Yeniden okunan kâğıt kayıtlı sonuçla aynı kâğıt sayılır mı (eşik 0,9). */
export const SAME_SHEET = 0.9;

/** Sınava girmeyen öğrenciler: listede olup sonucu bulunmayanlar (şube süzgeciyle). */
export function absentees(students, rows, sinif = '') {
  const has = new Set(rows.map((r) => r.no));
  return students.filter((s) => !has.has(s.no) && (!sinif || s.sinif === sinif));
}

/**
 * Yayınevinin soru/kazanım dosyasından (Excel/CSV satırları) sınav bilgisi: her sorunun kazanımı ve varsa dersi ve cevabı.
 * Başlık satırında "Soru" ve "Kazanım/Konu/Kod" sütunları aranır; "Ders" ve "Cevap/Anahtar" sütunları isteğe bağlıdır.
 * Kazanım kodu ve adı ayrı sütunlardaysa birleştirilir ("T.8.1.1 Paragrafta ana düşünce").
 * Döner: { kazanimText, key, sectionsText, count, errors }.
 */
export function outcomesFromRows(rows, n) {
  const low = (s) => String(s ?? '').trim().toLocaleLowerCase('tr-TR');
  let hi = -1, H = [];
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const r = (rows[i] || []).map(low);
    if (r.some((c) => /^soru|^s\.? ?no$|^sıra$/.test(c)) && r.some((c) => /kazanım|kazanim|konu|kod|hedef/.test(c))) { hi = i; H = r; break; }
  }
  const errors = [];
  if (hi < 0) return { kazanimText: '', key: '', sectionsText: '', count: 0, errors: ['Başlık satırı bulunamadı: dosyada "Soru" ve "Kazanım" (ya da "Konu") sütunları olmalı.'] };
  const col = (re, not) => H.findIndex((c) => re.test(c) && !(not && not.test(c)));
  const iQ = col(/^soru|^s\.? ?no$|^sıra$/, /kazanım|konu|kod/), iCode = col(/kod/), iName = col(/kazanım|kazanim|konu|hedef/, /kod/);
  const iDers = col(/^ders|^test|^alan/), iKey = col(/cevap|anahtar|doğru/);
  const items = [];
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i] || [], q = parseInt(String(r[iQ] ?? '').trim(), 10);
    if (!q) continue;
    if (q < 1 || q > n) { errors.push(`${i + 1}. satır: soru ${q}, sınav ${n} soruluk.`); continue; }
    const kz = [iCode >= 0 ? String(r[iCode] ?? '').trim() : '', iName >= 0 ? String(r[iName] ?? '').trim() : ''].filter(Boolean).join(' ').replace(/\s+/g, ' ');
    items.push({ q, kz, ders: iDers >= 0 ? String(r[iDers] ?? '').trim() : '', cevap: iKey >= 0 ? String(r[iKey] ?? '').trim().toLocaleUpperCase('tr-TR') : '' });
  }
  items.sort((a, b) => a.q - b.q);
  const kazanimText = items.filter((x) => x.kz).map((x) => `${x.q}: ${x.kz}`).join('\n');
  let key = '';
  if (iKey >= 0 && items.some((x) => /^[A-E]$/.test(x.cevap))) { const a = new Array(n).fill('-'); for (const x of items) if (/^[A-E]$/.test(x.cevap)) a[x.q - 1] = x.cevap; key = a.join('').replace(/-+$/, ''); }
  // ardışık aynı ders → "Ders baş-son"
  const secs = [];
  for (const x of items) { if (!x.ders) continue; const last = secs[secs.length - 1]; if (last && last.ad === x.ders && x.q === last.son + 1) last.son = x.q; else secs.push({ ad: x.ders, bas: x.q, son: x.q }); }
  return { kazanimText, key, sectionsText: secs.map((s) => `${s.ad} ${s.bas}-${s.son}`).join('\n'), count: items.filter((x) => x.kz).length, errors };
}

/** Telefonu toplu SMS biçimine çevirir (905XXXXXXXXX); Türkiye cep numarası değilse ''. */
export function smsPhone(t) {
  let d = String(t || '').replace(/\D/g, '');
  if (d.startsWith('0090')) d = d.slice(2);
  if (d.length === 10 && d[0] === '5') d = '90' + d;
  if (d.length === 11 && d.startsWith('05')) d = '9' + d;
  return /^905\d{9}$/.test(d) ? d : '';
}
/** Mesaj şablonunu doldurur: {ad} {no} {sinif} {sinav} {net} {puan} {sira} {n} {baglanti}. */
export function fillTemplate(tpl, v) {
  return String(tpl || '').replace(/\{(\w+)\}/g, (m, k) => (v[k] == null || v[k] === '' ? '–' : String(v[k]))).replace(/\s+/g, ' ').trim();
}

/** Binom kuyruğu: P(X ≥ k), X ~ Binom(n, 1/2). Anahtar hatası denetiminde küçük sınıfta rastlantıyı ayırmak için. */
export function binomUst(k, n) {
  if (k <= 0) return 1;
  if (n > 900) { const z = (k - 0.5 - n / 2) / Math.sqrt(n / 4); return 0.5 * Math.exp(-0.717 * z - 0.416 * z * z); } // büyük n: normal kuyruk yaklaşımı
  let p = 0, c = 1; // c = C(n, i)
  for (let i = 0; i <= n; i++) { if (i >= k) p += c; c = c * (n - i) / (i + 1); }
  return p / Math.pow(2, n);
}

/**
 * Numarası okunamamış kayıtlı kâğıt (geçici numara "?…#…") ile yeni okunan numarasız kâğıt aynı kâğıt mı?
 * Yalnızca çok açıksa evet: okunabilen numara haneleri aynı ve en az bir rakam okunmuş, en az 10 işaretli soru ve en az
 * %98 aynı cevap. Çok başarılı iki öğrencinin kâğıdı %90 eşiğinde birbirine benzer; biri sessizce silinmesin.
 */
export function ayniEslesmemis(kayitNo, kayitCevap, yeniNo, yeniCevap) {
  const a = String(kayitNo || '').replace(/^\?/, '').split('#')[0], b = String(yeniNo || '').trim();
  if (a.length !== b.length || !/[0-9]/.test(b)) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== '?' && b[i] !== '?' && a[i] !== b[i]) return false;
  if (String(yeniCevap || '').replace(/ /g, '').length < 10) return false;
  return sameSheet(kayitCevap, yeniCevap) >= 0.98;
}
