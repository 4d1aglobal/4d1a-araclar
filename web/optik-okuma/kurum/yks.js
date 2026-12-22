// YKS oturum birleştirme: TYT ve AYT denemelerinin netlerinden yaklaşık TYT, SAY, EA ve SÖZ puanları.
// Formül sitedeki AYT puan aracıyla aynı: puan = taban + TYT katkısı × TYT payı (alan puanlarında) + AYT katkısı.
// Saf hesap; DOM'a ve ağa dokunmaz. Puanlar yaklaşıktır (standart puan dağılımı tahmin).
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Değerlendirilmiş sonuçtan ders koduna göre netler: { kod: net }. */
export function netsByCode(ev) {
  const out = {}; if (!ev || !ev.ok) return out;
  for (const s of ev.secs || []) if (s.code) out[s.code] = (out[s.code] || 0) + (s.netPuan ?? s.net); // iptal kuralıyla ölçeklenen net: karnedeki puanla aynı
  return out;
}

/**
 * tyt, ayt: { kod: net }. P: ayt-puan-hesapla parametreleri.
 * Döner: { tyt, say, ea, soz } (şart sağlanmazsa null) ve { tytKatki, ayt:{ alan: katki } }.
 * Şartlar (ÖSYM 2026-YKS Kılavuzu): TYT için Türkçe ya da Temel Matematikten en az 0,5 net;
 * alan puanı için TYT puanı hesaplanmış olmalı ve alanın AYT testlerinden en az birinde 0,5 net.
 */
export function yksScores(tyt, ayt, P) {
  const n = (o, id) => Math.max(0, o[id] || 0), min = P.olcek.min, max = P.olcek.max;
  const sart = P.min_net_sart || { ders: ['turkce', 'mat'], net: 0.5 };
  const tytOk = sart.ders.some((d) => (tyt[d] || 0) >= sart.net);
  const tytSum = P.tyt.dersler.reduce((s, c) => s + n(tyt, c.id) * c.agirlik, 0);
  const out = { tyt: tytOk ? clamp(P.tyt.taban + tytSum, min, max) : null };
  for (const [alan, a] of Object.entries(P.ayt.alanlar)) {
    if (!['say', 'ea', 'soz'].includes(alan)) continue;
    const has = a.dersler.some((c) => (ayt[c.id] || 0) >= 0.5);
    const aSum = a.dersler.reduce((s, c) => s + n(ayt, c.id) * c.agirlik, 0);
    out[alan] = tytOk && has ? clamp(P.tyt.taban + tytSum * P.ayt.tyt_payi + aSum, min, max) : null;
  }
  return out;
}

/**
 * Öğrenci başına birleşik satırlar. tytRows / aytRowsList: değerlendirilmiş sonuçlar (no, ev).
 * Birden çok AYT oturumunda aynı ders iki kez varsa yüksek net alınır.
 * Döner: [{ no, tyt, say, ea, soz, girdi: { tyt: bool, ayt: bool } }] ve alan sıraları (sayRank…).
 */
/**
 * OBP (ÖSYM 2026-YKS Kılavuzu): diploma notu × 5; 50'nin altı ve bildirilmeyen 50 sayılır (250–500).
 * Yerleştirme puanına katkı OBP × 0,12; önceki yıl ÖSYM'ce yerleştirilmişse OBP × 0,06.
 * st: { diploma, yerlesmis }. Döner: { obp, katki, varsayilan }.
 */
export function obpOf(st, P) {
  const o = P.obp || { diploma_carpan: 5, katki: 0.12, katki_yerlesmis: 0.06 };
  const d = st && st.diploma != null && Number.isFinite(+st.diploma) ? +st.diploma : null;
  const obp = Math.max(50, Math.min(100, d ?? 50)) * o.diploma_carpan;
  return { obp, katki: obp * (st && st.yerlesmis ? o.katki_yerlesmis : o.katki), varsayilan: d == null };
}

/**
 * students: isteğe bağlı Map(no → öğrenci). Verilirse puanlara OBP katkısı eklenir (yerleştirme puanı),
 * satırda obp, obpKatki ve obpVarsayilan alanları bulunur. Hesaplanamayan puan null kalır.
 */
export function combineSessions(tytRows, aytRowsList, P, students = null) {
  const byNo = new Map();
  const get = (no) => { if (!byNo.has(no)) byNo.set(no, { no, tytN: null, aytN: {} }); return byNo.get(no); };
  // numarası okunamamış kâğıt bir öğrenci değildir: sıralamaya girip başkasının sırasını düşürmesin
  for (const r of tytRows) if (r.ev && r.ev.ok && !r.eslesmedi) get(r.no).tytN = netsByCode(r.ev);
  for (const rows of aytRowsList) for (const r of rows) if (r.ev && r.ev.ok && !r.eslesmedi) { const g = get(r.no), nn = netsByCode(r.ev); for (const k in nn) g.aytN[k] = Math.max(g.aytN[k] ?? -1e9, nn[k]); }
  const out = [...byNo.values()].map((g) => ({ no: g.no, girdi: { tyt: !!g.tytN, ayt: Object.keys(g.aytN).length > 0 }, ...yksScores(g.tytN || {}, g.aytN, P) }));
  if (students) for (const x of out) {
    const o = obpOf(students.get(String(x.no)), P);
    x.obp = o.obp; x.obpKatki = o.katki; x.obpVarsayilan = o.varsayilan;
    for (const f of ['tyt', 'say', 'ea', 'soz']) if (x[f] != null) x[f] += o.katki;
  }
  for (const f of ['tyt', 'say', 'ea', 'soz']) {
    const s = out.filter((x) => x[f] != null).sort((a, b) => b[f] - a[f]);
    s.forEach((x, i) => { x[f + 'Sira'] = i > 0 && Math.abs(x[f] - s[i - 1][f]) < 1e-9 ? s[i - 1][f + 'Sira'] : i + 1; });
  }
  return out;
}
