// Yanlış defteri: öğrencinin kendi kitapçığındaki soru numarasıyla yanlış ve boş bıraktığı sorular, ders ve kazanımıyla.
// Saf hesap; DOM'a ve ağa dokunmaz.
import { LET } from '../logic.js';
import { keyOf, rowsInA, effKey } from './analiz.js';

/** Sınavda her sorunun (A sırasıyla) kurumda doğru cevaplanma oranı. */
export function correctRates(exam, rows) {
  const use = rowsInA(exam, rows.filter((x) => x.ev && x.ev.ok)), key = effKey(exam, 'A');
  return Array.from({ length: exam.n }, (_, q) => (use.length && LET.includes(key[q] || '-') ? use.filter((x) => x.answers[q] === key[q]).length / use.length : null));
}

/**
 * Bir öğrencinin bir sınavdaki yanlış defteri.
 * r: öğrencinin sonuç kaydı (answers kendi kitapçığının sırasıyla), rates: correctRates(exam, rows).
 * Döner: { kitapcik, items:[{ no (kendi kitapçığındaki soru), ders, kazanim, cevap, dogru, durum, kurum, oncelik }], strateji }
 * oncelik: kurumun en az %70'inin doğru yaptığı soruda yanlış ya da boş → 'önce' (en kolay kazanılacak puan).
 */
export function wrongBook(exam, r, rates) {
  const key = keyOf(exam, r), ans = String(r.answers || ''), n = exam.n, items = [];
  if (!key) return { kitapcik: r.booklet || '', items, strateji: null, eksikKitapcik: true };
  const sira = exam.booklet && r.booklet && r.booklet !== 'A' ? exam.sira && exam.sira[r.booklet] : null;
  const toA = (i) => (!exam.booklet || r.booklet === 'A' ? i : sira ? sira.q[i] : null);
  const secs = exam.sections || [], codes = exam.kazanim || [];
  for (let i = 0; i < n; i++) {
    const k = key[i]; if (!LET.includes(k || '-')) continue; // iptal
    const a = ans[i] || ' '; if (a === k) continue;
    const qa = toA(i), sec = secs.find((s) => i + 1 >= s.from && i + 1 <= s.to);
    const kurum = qa != null && rates ? rates[qa] : null;
    items.push({ no: i + 1, ders: sec ? sec.name : '', kazanim: qa != null ? String(codes[qa] || '').trim() : '', cevap: a === ' ' ? '' : a === '*' ? 'çift' : a, dogru: k, durum: a === ' ' ? 'boş' : a === '*' ? 'geçersiz' : 'yanlış', kurum, oncelik: kurum != null && kurum >= 0.7 ? 'önce' : '' });
  }
  // strateji: son çeyrekte boş yoğunluğu ve kolay sorulardaki kayıp
  const qn = Math.max(1, Math.floor(n / 4)); let bosSon = 0, bosIlk = 0;
  for (let i = 0; i < qn; i++) { if ((ans[i] || ' ') === ' ') bosIlk++; if ((ans[n - 1 - i] || ' ') === ' ') bosSon++; }
  const kolay = items.filter((x) => x.oncelik).length;
  const notes = [];
  if (bosSon >= Math.max(3, qn * 0.4) && bosSon > 2 * bosIlk) notes.push(`Son ${qn} sorunun ${bosSon} tanesi boş: süre yetmemiş olabilir; zor soruları sona bırakmayı deneyin.`);
  if (kolay >= 3) notes.push(`Kurumun çoğunun doğru yaptığı ${kolay} soruda puan kaybedildi; önce bunlara bakın.`);
  const y = items.filter((x) => x.durum === 'yanlış').length, b = items.filter((x) => x.durum === 'boş').length;
  if (exam.penalty && y >= 8 && y > 2 * Math.max(1, b)) notes.push(`Yanlış sayısı (${y}) boşun (${b}) çok üstünde; emin olunmayan sorularda tahmin ${exam.penalty} yanlışta bir doğruyu götürür.`);
  return { kitapcik: exam.booklet ? r.booklet || '' : '', items, strateji: notes };
}

/** Kazanım özeti: defterdeki maddeleri kazanıma göre toplar (en çok kaçırılan üstte). */
export function byOutcome(items) {
  const m = new Map();
  for (const x of items) { if (!x.kazanim) continue; const k = m.get(x.kazanim) || { kazanim: x.kazanim, ders: x.ders, sorular: [] }; k.sorular.push(x.no); m.set(x.kazanim, k); }
  return [...m.values()].sort((a, b) => b.sorular.length - a.sorular.length);
}
