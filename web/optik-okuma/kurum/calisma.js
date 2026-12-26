// Kişiye özel çalışma listesi: öğrencinin son denemelerdeki yanlış ve boşlarından konu (kazanım) bazında öncelik sırası.
// Saf hesap; DOM'a ve ağa dokunmaz.
import { LET } from '../logic.js';
import { rowsInA, effKey, tekil } from './analiz.js';
import { wrongBook } from './defter.js';

/** Her eski deneme, bir sonrakinin bu kadarı ağırlık taşır. */
const ESKIME = 0.75;
/** "Kurumun çoğu yaptı" demek için sınava giren en az başka öğrenci sayısı. */
const EN_AZ_KISI = 5;
const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ');
const keyFor = (ders, konu) => `${norm(ders).toLocaleLowerCase('tr-TR')}|${norm(konu).toLocaleLowerCase('tr-TR')}`;

const add = (list, i, exam, no) => { let e = list.find((y) => y.i === i); if (!e) list.push(e = { i, deneme: exam.ad, tarih: exam.tarih || '', no: [] }); e.no.push(no); };

/** Konunun neden listede olduğu, sayılarla. */
function reason(x) {
  const p = [`${x.toplam} soruda ${x.kayip} kayıp (${[x.yanlis ? `${x.yanlis} yanlış` : '', x.bos ? `${x.bos} boş` : ''].filter(Boolean).join(', ')})`];
  if (x.deneme > 1) p.push(`${x.deneme} denemede`);
  if (x.kolay) p.push(x.kolay === x.kayip ? 'kurumun çoğu doğru yaptı' : `kurumda kolay: ${x.kolay}`);
  if (x.toplam === 1) p.push('tek soruya dayanıyor');
  return p.join('; ');
}
/** Nasıl çalışılacağı. Yanlış ve boşun gerçek nedeni bilinmez; bu bir öneridir, öğretmenin görüşü esastır. */
function advice(x) {
  if (x.kolay * 2 >= x.kayip && x.kolay) return 'Kısa bir konu tekrarı yapın, kaçırdığınız soruları yeniden çözün.';
  if (x.bos > x.yanlis) return 'Konuyu baştan çalışın, kolay sorulardan başlayın.';
  if (x.deneme > 1) return 'Konuyu öğretmeninizle yeniden ele alın, sonra soru çözün.';
  return 'Yanlışlarınızı yeniden çözün, karıştırdığınız noktayı bulun.';
}

/** Sınavın bütün öğrenciler için ortak sayımları; şube listesi hazırlanırken her öğrencide yeniden yapılmaz. */
export function prepareExam(exam, rows) {
  const key = effKey(exam, 'A'), inA = rowsInA(exam, tekil(rows).filter((x) => x.ev && x.ev.ok));
  const right = Array.from({ length: exam.n }, (_, q) => (LET.includes(key[q] || '-') ? inA.filter((x) => x.answers[q] === key[q]).length : 0));
  return { exam, key, right, n: inA.length, rows: new Map(rows.map((r) => [String(r.no), r])), inA: new Map(inA.map((r) => [String(r.no), r])) };
}

/**
 * Öğrencinin çalışma listesi. prepared: prepareExam çıktıları, eskiden yeniye.
 * Puan: konuda kaçırılan her sorunun net değeri (doğru sayılsa +1, yanlışsa götürdüğü pay da geri gelir) × sorunun
 * kurumdaki yapılabilirliği (öğrencinin kendisi hariç doğru oranı) × denemenin yeniliği; deneme ağırlıklarına bölünür.
 * Yani "bu konu öğrenilirse deneme başına yaklaşık kaç net gelir" tahminidir; yalnızca sıralamada kullanılır.
 * Döner: { denemeler, konular:[{ ders, konu, toplam, kayip, yanlis, bos, deneme, kolay, puan, oncelik, tekSoru, neden, oneri, sorular }],
 *          duzelen:[{ ders, konu }], konusuz:[{ ders, kayip, sorular }] }
 */
export function studyPlan(no, prepared) {
  no = String(no);
  const mine = prepared.filter((p) => { const r = p.rows.get(no); return r && r.ev && r.ev.ok; });
  const topics = new Map(), rest = new Map(); let wSum = 0;
  mine.forEach((p, i) => {
    const { exam } = p, r = p.rows.get(no), a = p.inA.get(no), w = ESKIME ** (mine.length - 1 - i), codes = exam.kazanim || [];
    wSum += w;
    const dersOf = (q) => { const s = (exam.sections || []).find((x) => q + 1 >= x.from && q + 1 <= x.to); return s ? norm(s.name) : ''; };
    const book = wrongBook(exam, r, null);
    const sira = exam.booklet && r.booklet && r.booklet !== 'A' && exam.sira ? exam.sira[r.booklet] : null;
    const kendiNo = (q) => (sira ? sira.q.indexOf(q) : q) + 1; // öğrencinin kendi kitapçığındaki soru numarası
    // konusu bilinen sorular (A sırasıyla): doğrular da sayılır ki "4 soruda 1 kayıp" ile "4 soruda 4 kayıp" ayrılsın
    if (a) for (let q = 0; q < exam.n; q++) {
      const konu = norm(codes[q]); if (!konu || !LET.includes(p.key[q] || '-')) continue;
      const ders = dersOf(q), k = keyFor(ders, konu);
      if (!topics.has(k)) topics.set(k, { ders, konu, toplam: 0, kayip: 0, yanlis: 0, bos: 0, kolay: 0, ham: 0, gecmis: new Map(), sorular: [] });
      const t = topics.get(k), ch = a.answers[q] || ' ', ok = ch === p.key[q];
      const g = t.gecmis.get(i) || { toplam: 0, kayip: 0 }; t.gecmis.set(i, g);
      t.toplam++; g.toplam++;
      if (ok) continue;
      add(t.sorular, i, exam, kendiNo(q));
      t.kayip++; g.kayip++; if (ch === ' ') t.bos++; else t.yanlis++;
      const others = p.n - 1, rate = (p.right[q] + 1) / (others + 2); // az kâğıtta oran 0,5'e çekilir
      if (others >= EN_AZ_KISI && p.right[q] / others >= 0.7) t.kolay++;
      t.ham += w * rate * (1 + (ch !== ' ' && exam.penalty ? 1 / exam.penalty : 0));
    }
    // konusu bilinmeyen sorular (kazanım girilmemiş ya da kitapçık sırası bilinmiyor) ders altında ayrı toplanır
    for (const x of book.items) {
      if (x.kazanim) continue;
      const d = norm(x.ders) || 'Dersi belirtilmemiş';
      if (!rest.has(d)) rest.set(d, { ders: d, kayip: 0, sorular: [] });
      const o = rest.get(d); o.kayip++; add(o.sorular, i, exam, x.no);
    }
  });
  const konular = [], duzelen = [];
  for (const t of topics.values()) {
    if (!t.kayip) continue;
    const son = t.gecmis.get(Math.max(...t.gecmis.keys()));
    // son görüldüğü denemede en az iki sorusu olup hepsi doğruysa konu toparlanmış sayılır; tek doğru rastlantı olabilir
    if (son.toplam >= 2 && !son.kayip) { duzelen.push({ ders: t.ders, konu: t.konu }); continue; }
    const deneme = [...t.gecmis.values()].filter((g) => g.kayip).length;
    const x = { ders: t.ders, konu: t.konu, toplam: t.toplam, kayip: t.kayip, yanlis: t.yanlis, bos: t.bos, kolay: t.kolay, deneme, puan: t.ham / wSum, tekSoru: t.toplam === 1, sorular: t.sorular };
    konular.push({ ...x, neden: reason(x), oneri: advice(x) });
  }
  for (const x of [...konular, ...rest.values()]) for (const e of x.sorular) e.no.sort((a, b) => a - b);
  konular.sort((a, b) => b.puan - a.puan || b.kayip - a.kayip || a.konu.localeCompare(b.konu, 'tr', { numeric: true }));
  konular.forEach((x, i) => { x.oncelik = i < 3 ? 'önce' : i < 8 ? 'sonra' : 'zaman kalırsa'; });
  return { denemeler: mine.map((p) => ({ ad: p.exam.ad, tarih: p.exam.tarih || '' })), konular, duzelen, konusuz: [...rest.values()].sort((a, b) => b.kayip - a.kayip) };
}
