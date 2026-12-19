// Takip hesapları: anahtar değişikliğinin etkisi, rehberlik erken uyarı listesi, kâğıt sayım mutabakatı.
// Saf hesap; DOM'a ve ağa dokunmaz.
import { evaluate, rank } from './analiz.js';

const KEY_FIELDS = ['keyA', 'keyB', 'keyC', 'keyD', 'booklet', 'books', 'penalty', 'n'];
/** Puanlamayı etkileyen bir şey değişti mi? (anahtarlar, iptal, iptal kuralı, yanlış kuralı) */
export function scoringChanged(a, b) {
  if (!a || !b) return false;
  if (KEY_FIELDS.some((k) => (a[k] ?? '') !== (b[k] ?? ''))) return true;
  return JSON.stringify(a.iptal || {}) !== JSON.stringify(b.iptal || {}) || (a.iptalKural || '') !== (b.iptalKural || '') || JSON.stringify(a.alt || {}) !== JSON.stringify(b.alt || {});
}

/**
 * Eski ve yeni sınav ayarıyla sonuçları karşılaştırır (net ve kurum sırası).
 * results: sonuç kayıtları. Döner: [{ no, eskiNet, yeniNet, eskiSira, yeniSira }] yalnızca değişenler, net farkına göre.
 */
export function keyChanges(oldEx, newEx, results) {
  const run = (ex) => rank(results.map((r) => ({ ...r, ev: evaluate(ex, r, null) })), 'net');
  const a = new Map(run(oldEx).map((x) => [x.id ?? x.no, x])), out = [];
  for (const y of run(newEx)) {
    const x = a.get(y.id ?? y.no); if (!x) continue;
    const dn = (y.ev.ok ? y.ev.net : 0) - (x.ev.ok ? x.ev.net : 0);
    if (Math.abs(dn) > 1e-9 || x.sira !== y.sira) out.push({ no: y.no, eskiNet: x.ev.ok ? x.ev.net : null, yeniNet: y.ev.ok ? y.ev.net : null, eskiSira: x.sira ?? null, yeniSira: y.sira ?? null });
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
  const last = list[list.length - 1], out = [];
  for (const st of students) {
    const nets = [], warn = [];
    for (const s of list) { const r = s.rows.find((x) => x.no === st.no && x.ev.ok); nets.push(r ? { net: r.ev.net, r, exam: s.exam } : null); }
    const taken = nets.filter(Boolean);
    if (!taken.length) continue; // hiç girmemiş öğrenci (yeni kayıt ya da başka program) listeye alınmaz
    const lastR = nets[nets.length - 1];
    // son sınava girmedi (öğrenci o sınavın şubesindeyse)
    const lastSinif = new Set(last.rows.map((x) => x.sinif).filter(Boolean));
    if (!lastR && (!lastSinif.size || lastSinif.has(st.sinif))) warn.push(`son sınava (${last.exam.ad}) girmedi`);
    // art arda düşüş
    const seq = taken.slice(-(dusus + 1)).map((x) => x.net);
    if (seq.length === dusus + 1 && seq.every((v, i) => i === 0 || v < seq[i - 1])) warn.push(`${dusus + 1} sınavdır neti düşüyor (${seq.map((v) => v.toFixed(1).replace('.', ',')).join(' → ')})`);
    // kendi ortalamasının belirgin altında
    if (lastR && taken.length >= 3) {
      const prev = taken.slice(0, -1).map((x) => x.net), m = prev.reduce((a, b) => a + b, 0) / prev.length;
      if (m > 0 && lastR.net < m * (1 - oranDusus)) warn.push(`son neti kendi ortalamasının %${Math.round((1 - lastR.net / m) * 100)} altında`);
    }
    // son sınavda eşiğin altındaki dersler
    if (lastR) {
      const secs = (lastR.exam.sections || []), low = [];
      lastR.r.ev.secs.forEach((x, i) => { const sec = secs[i]; if (!sec) return; const q = sec.to - sec.from + 1; if (q >= 5 && x.net / q < esik) low.push(sec.name); });
      if (low.length) warn.push(`son sınavda %${Math.round(esik * 100)} başarının altında: ${low.join(', ')}`);
    }
    if (warn.length) {
      const t = taken.map((x) => x.net);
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
