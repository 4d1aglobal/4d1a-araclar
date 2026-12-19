// Salon yerleşimi ve dağıtım/toplama denetimi. Saf hesap; DOM'a ve ağa dokunmaz.

/** "Salon 1: 30" ya da "Salon 1 30" satırlarını okur. Döner: { halls:[{ ad, kap }], errors } */
export function parseHalls(text) {
  const halls = [], errors = [];
  String(text || '').split(/\r?\n/).forEach((line, i) => {
    const t = line.trim(); if (!t) return;
    const m = /^(.+?)\s*[:;\t,]?\s+(\d{1,3})$/.exec(t) || /^(.+?)\s*[:;\t,]\s*(\d{1,3})$/.exec(t);
    if (!m) { errors.push(`${i + 1}. satır anlaşılamadı: "${t}". Örnek: "Salon 1: 30".`); return; }
    const ad = m[1].trim(), kap = +m[2];
    if (!kap) { errors.push(`${ad}: kapasite 0 olamaz.`); return; }
    if (halls.some((h) => h.ad.toLocaleLowerCase('tr-TR') === ad.toLocaleLowerCase('tr-TR'))) { errors.push(`${ad} iki kez yazılmış.`); return; }
    halls.push({ ad, kap });
  });
  return { halls, errors };
}

function rng(seed) {
  let h = 0x811c9dc5; for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193); }
  let s = h >>> 0;
  return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

/**
 * Öğrencileri salonlara yerleştirir. mode: 'karisik' (şubeler sırayla dağıtılır, yan yana oturanlar farklı
 * şubeden gelir; şube içi sıra tohumla karışır) ya da 'numara' (numara sırasıyla).
 * books: 'AB', 'ABCD' ya da '' — kitapçık sıra numarasına göre dönüşümlü verilir (yan sıralar farklı kitapçık alır).
 * Döner: { atama: { [no]: [salonIdx, sira, kitapcik] }, kalan: [no…] }
 */
export function place(students, halls, { mode = 'karisik', books = '', seed = 1 } = {}) {
  const coll = new Intl.Collator('tr', { numeric: true });
  let order;
  if (mode === 'numara') order = students.slice().sort((a, b) => coll.compare(String(a.no), String(b.no)));
  else {
    const R = rng(seed), groups = new Map();
    for (const s of students) { const k = s.sinif || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
    const lists = [...groups.keys()].sort(coll.compare).map((k) => {
      const a = groups.get(k).slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a;
    });
    // en kalabalık şubeden başlayarak sırayla birer öğrenci: aynı şubeden olanlar olabildiğince ayrılır
    lists.sort((a, b) => b.length - a.length);
    order = []; let left = students.length, k = 0;
    while (left) { const L = lists[k % lists.length]; if (L.length) { order.push(L.shift()); left--; } k++; }
  }
  const atama = {}, kalan = []; let h = 0, sira = 0;
  for (const s of order) {
    while (h < halls.length && sira >= halls[h].kap) { h++; sira = 0; }
    if (h >= halls.length) { kalan.push(s.no); continue; }
    sira++;
    atama[s.no] = [h, sira, books ? books[(sira - 1) % books.length] : ''];
  }
  return { atama, kalan };
}

/** Salon özeti: [{ ad, kap, n, kitap: { A: 12, … } }] */
export function hallSummary(plan) {
  const out = plan.salonlar.map((h) => ({ ...h, n: 0, kitap: {} }));
  for (const no in plan.atama) { const [hi, , L] = plan.atama[no]; const o = out[hi]; if (!o) continue; o.n++; if (L) o.kitap[L] = (o.kitap[L] || 0) + 1; }
  return out;
}

/**
 * Dağıtım/toplama denetimi: okunan kâğıtlar salon planıyla karşılaştırılır.
 * rows: [{ no, booklet }], byNo: Map(no → öğrenci).
 * Döner: { salonlar:[{ ad, beklenen, okunan, eksik:[{no,ad,sira}], farkli:[{no,ad,sira,atanan,kagit}] }], planDisi:[{no,ad}] }
 */
export function distributionCheck(plan, rows, byNo) {
  const res = plan.salonlar.map((h) => ({ ad: h.ad, beklenen: 0, okunan: 0, eksik: [], farkli: [] }));
  const read = new Map(rows.map((r) => [String(r.no), r]));
  for (const no in plan.atama) {
    const [hi, sira, L] = plan.atama[no], o = res[hi]; if (!o) continue;
    o.beklenen++;
    const r = read.get(String(no)), ad = (byNo.get(String(no)) || {}).ad || '';
    if (!r) { o.eksik.push({ no, ad, sira }); continue; }
    o.okunan++;
    if (L && r.booklet && r.booklet !== L) o.farkli.push({ no, ad, sira, atanan: L, kagit: r.booklet });
  }
  for (const o of res) { o.eksik.sort((a, b) => a.sira - b.sira); o.farkli.sort((a, b) => a.sira - b.sira); }
  const planDisi = rows.filter((r) => r.no && !plan.atama[r.no]).map((r) => ({ no: r.no, ad: (byNo.get(String(r.no)) || {}).ad || '' }));
  return { salonlar: res, planDisi };
}
