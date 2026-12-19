// Anket: anonim, cevap anahtarı olmayan optik form. Her soru 5'li ölçekle (A en olumlu) değerlendirilir.
// Saf hesap; DOM'a ve ağa dokunmaz.
import { LET } from '../logic.js';

export const SCALES = {
  katilim: ['Kesinlikle katılıyorum', 'Katılıyorum', 'Kararsızım', 'Katılmıyorum', 'Kesinlikle katılmıyorum'],
  memnuniyet: ['Çok memnunum', 'Memnunum', 'Kararsızım', 'Memnun değilim', 'Hiç memnun değilim'],
  yeterlilik: ['Çok iyi', 'İyi', 'Orta', 'Zayıf', 'Çok zayıf'],
};

/** Anket sorularını satırlardan okur (boş satırlar atlanır, baştaki "1." / "1)" numarası silinir). */
export function parseQuestions(text) {
  return String(text || '').split(/\r?\n/).map((l) => l.trim().replace(/^\d+\s*[.)-]\s*/, '')).filter(Boolean).slice(0, 120);
}

/** Anonim kâğıt numarası: sınavdaki en büyük "Kxxxx" numarasının bir fazlası. */
export function nextAnonNo(results) {
  let max = 0; for (const r of results) { const m = /^K(\d+)$/.exec(r.no || ''); if (m) max = Math.max(max, +m[1]); }
  return `K${String(max + 1).padStart(4, '0')}`;
}

/**
 * Soru başına dağılım ve ortalama (A=5 … E=1; 4 şıkta A=4 … D=1). Boş ve çift işaret ortalamaya girmez.
 * Döner: { n, sorular:[{ no, metin, say:[..], bos, gecersiz, yanit, ort, olumlu (ilk iki şık oranı) }] }
 */
export function surveyStats(exam, results) {
  const k = exam.choices || 5, qs = exam.anketSorular || [];
  const sorular = Array.from({ length: exam.n }, (_, i) => ({ no: i + 1, metin: qs[i] || `${i + 1}. soru`, say: new Array(k).fill(0), bos: 0, gecersiz: 0 }));
  for (const r of results) {
    const a = String(r.answers || '');
    for (let i = 0; i < exam.n; i++) { const ch = a[i] || ' ', j = LET.indexOf(ch); if (ch === ' ') sorular[i].bos++; else if (ch === '*') sorular[i].gecersiz++; else if (j >= 0 && j < k) sorular[i].say[j]++; }
  }
  for (const s of sorular) {
    s.yanit = s.say.reduce((t, x) => t + x, 0);
    s.ort = s.yanit ? s.say.reduce((t, x, j) => t + x * (k - j), 0) / s.yanit : null;
    s.olumlu = s.yanit ? (s.say[0] + s.say[1]) / s.yanit : null;
  }
  return { n: results.length, sorular };
}

/** Grup karşılaştırması için genel ortalama (bütün soruların yanıt ağırlıklı ortalaması). */
export function overall(stats) {
  let t = 0, c = 0; for (const s of stats.sorular) if (s.ort != null) { t += s.ort * s.yanit; c += s.yanit; }
  return c ? t / c : null;
}
