// Takip hesapları: anahtar değişikliğinin etkisi, rehberlik erken uyarı listesi, kâğıt sayım mutabakatı.
// Saf hesap; DOM'a ve ağa dokunmaz.
import { evaluate, rank, examType } from './analiz.js';

const KEY_FIELDS = ['keyA', 'keyB', 'keyC', 'keyD', 'booklet', 'books', 'penalty', 'n'];
const secKey = (x) => (x.sections || []).map((s) => `${s.from}-${s.to}-${s.code || ''}`).join();
/** Puanlamayı etkileyen bir şey değişti mi? (anahtarlar, iptal, iptal kuralı, yanlış kuralı) */
export function scoringChanged(a, b) {
  if (!a || !b) return false;
  if (KEY_FIELDS.some((k) => (a[k] ?? '') !== (b[k] ?? ''))) return true;
  return JSON.stringify(a.iptal || {}) !== JSON.stringify(b.iptal || {}) || (a.iptalKural || '') !== (b.iptalKural || '') || JSON.stringify(a.alt || {}) !== JSON.stringify(b.alt || {}) || secKey(a) !== secKey(b);
}

/**
 * Eski ve yeni sınav ayarıyla sonuçları karşılaştırır (net, puan ve kurum sırası).
 * results: sonuç kayıtları, P: puan türü parametreleri (varsa sıra puana göredir, Sonuçlar sekmesiyle aynı).
 * Döner: [{ no, eskiNet, yeniNet, eskiPuan, yeniPuan, eskiSira, yeniSira }] yalnızca değişenler, net farkına göre.
 */
export function keyChanges(oldEx, newEx, results, P = null) {
  const run = (ex) => rank(results.map((r) => ({ ...r, ev: evaluate(ex, r, P) })), ex.scoreType && P ? 'puan' : 'net');
  const a = new Map(run(oldEx).map((x) => [x.id ?? x.no, x])), out = [];
  for (const y of run(newEx)) {
    const x = a.get(y.id ?? y.no); if (!x) continue;
    const dn = (y.ev.ok ? y.ev.net : 0) - (x.ev.ok ? x.ev.net : 0);
    const dp = (y.ev.puan ?? 0) - (x.ev.puan ?? 0);
    if (Math.abs(dn) > 1e-9 || Math.abs(dp) > 0.005 || x.sira !== y.sira) out.push({ no: y.no, eskiNet: x.ev.ok ? x.ev.net : null, yeniNet: y.ev.ok ? y.ev.net : null, eskiPuan: x.ev.puan ?? null, yeniPuan: y.ev.puan ?? null, eskiSira: x.sira ?? null, yeniSira: y.sira ?? null });
  }
  return out.sort((p, q) => Math.abs((q.yeniNet ?? 0) - (q.eskiNet ?? 0)) - Math.abs((p.yeniNet ?? 0) - (p.eskiNet ?? 0)) || (p.yeniSira ?? 1e9) - (q.yeniSira ?? 1e9));
}

/**
 * Rehberlik erken uyarı listesi. series: [{ exam, rows }] tarih sırasıyla (rows: değerlendirilmiş sonuçlar, ev.net, ev.secs).
 * students: [{ no, ad, sinif }]. o: { dusus (art arda düşüş sayısı, 2), oran (ders başarısı eşiği, 0,30), oranDusus (ortalamaya göre, 0,15) }
 * Döner: [{ no, ad, sinif, uyarilar:[metin], son, onceki }] — öncelik: uyarı sayısı, sonra son net.
 */
export function earlyWarnings(series, students, o = {}) {
  const dusus = o.dusus ?? 2, esik = o.oran ?? 0.3, oranDusus = o.oranDusus ?? 0.15;
  const list = series.filter((s) => s.rows.some((r) => r.ev && r.ev.ok));
  if (!list.length) return [];
  const out = [];
  const sinifOf = list.map((s) => new Set(s.rows.map((x) => x.sinif).filter(Boolean)));
  for (const st of students) {
    const warn = [];
    // öğrencinin sınavları: girdiği ya da şubesinden birinin girdiği sınavlar. 8. sınıfın LGS'si 12. sınıf için "girmedi" olmaz.
    const rel = list.filter((s, i) => !sinifOf[i].size || (st.sinif && sinifOf[i].has(st.sinif)) || s.rows.some((x) => x.no === st.no));
    const nets = rel.map((s) => { const r = s.rows.find((x) => x.no === st.no && x.ev.ok); return r ? { net: r.ev.net, r, exam: s.exam } : null; });
    const taken = nets.filter(Boolean);
    if (!taken.length) continue; // hiç girmemiş öğrenci (yeni kayıt ya da başka program) listeye alınmaz
    const last = rel[rel.length - 1], lastR = nets[nets.length - 1];
    if (!lastR) warn.push(last.rows.some((x) => x.no === st.no) ? `son sınavdaki (${last.exam.ad}) kâğıdı puanlanamadı` : `son sınava (${last.exam.ad}) girmedi`);
    // düşüş ve ortalama yalnızca aynı tür sınavlar arasında aranır (TYT neti ile AYT neti karşılaştırılmaz)
    const tip = examType(taken[taken.length - 1].exam), same = taken.filter((x) => examType(x.exam) === tip);
    // art arda düşüş
    const seq = same.slice(-(dusus + 1)).map((x) => x.net);
    if (seq.length === dusus + 1 && seq.every((v, i) => i === 0 || v < seq[i - 1])) warn.push(`${dusus + 1} sınavdır neti düşüyor (${seq.map((v) => v.toFixed(1).replace('.', ',')).join(' → ')})`);
    // kendi ortalamasının belirgin altında
    if (lastR && same.length >= 3) {
      const prev = same.slice(0, -1).map((x) => x.net), m = prev.reduce((a, b) => a + b, 0) / prev.length;
      if (m > 0 && lastR.net < m * (1 - oranDusus)) warn.push(`son neti kendi ortalamasının %${Math.round((1 - lastR.net / m) * 100)} altında`);
    }
    // son sınavda eşiğin altındaki dersler
    if (lastR) {
      const secs = (lastR.exam.sections || []), low = [];
      lastR.r.ev.secs.forEach((x, i) => { const sec = secs[i]; if (!sec) return; const q = x.cnt ?? sec.to - sec.from + 1; if (q >= 5 && x.net / q < esik) low.push(sec.name); });
      if (low.length) warn.push(`son sınavda %${Math.round(esik * 100)} başarının altında: ${low.join(', ')}`);
    }
    if (warn.length) {
      const t = same.map((x) => x.net);
      out.push({ no: st.no, ad: st.ad, sinif: st.sinif || '', uyarilar: warn, son: lastR ? lastR.net : null, onceki: t.length > (lastR ? 1 : 0) ? t[t.length - (lastR ? 2 : 1)] : null });
    }
  }
  return out.sort((a, b) => b.uyarilar.length - a.uyarilar.length || (a.son ?? -1e9) - (b.son ?? -1e9));
}

/** Kâğıt sayım mutabakatı: salon başına teslim edilen ile okunan. Döner: [{ ad, teslim, okunan, fark }] (teslim girilmeyen salon atlanır). */
export function reconcile(salonlar, teslim, okunan) {
  return salonlar.map((h, i) => ({ ad: h.ad, teslim: teslim && teslim[i] != null && teslim[i] !== '' ? +teslim[i] : null, okunan: okunan[i] || 0 }))
    .map((x) => ({ ...x, fark: x.teslim == null ? null : x.teslim - x.okunan }));
}
