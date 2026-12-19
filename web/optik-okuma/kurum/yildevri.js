// Yıl devri: şubeleri bir üst sınıfa taşıma, son sınıfı mezun olarak işaretleme, eski sınavları arşivleme.
// Saf hesap; DOM'a ve ağa dokunmaz.
const coll = new Intl.Collator('tr', { numeric: true });

/**
 * Şube adının bir üst sınıfı: "9-A" → "10-A", "11A" → "12A", "8/B" → "9/B". Baştaki sayı sınıf düzeyidir.
 * son: son sınıf (12 ya da 8); son sınıftaki şube mezun olur. Sayıyla başlamayan şube ("TYT Grubu") değişmez.
 * Döner: { yeni, mezun, degisir }
 */
export function nextClass(name, son = 12) {
  const s = String(name || '').trim(), m = /^(\d{1,2})(\s*[-/.]?\s*.*)$/.exec(s);
  if (!m) return { yeni: s, mezun: false, degisir: false };
  const lv = +m[1];
  if (lv < 1 || lv > son) return { yeni: s, mezun: false, degisir: false };
  if (lv === son) return { yeni: '', mezun: true, degisir: true };
  return { yeni: `${lv + 1}${m[2]}`, mezun: false, degisir: true };
}

/** Şube başına plan: [{ eski, yeni, mezun, n }] (şube adına göre sıralı; mezun şubeleri sonda). */
export function rolloverPlan(students, son = 12) {
  const count = new Map();
  for (const s of students) { if (s.mezun) continue; const c = String(s.sinif || '').trim(); count.set(c, (count.get(c) || 0) + 1); }
  return [...count].map(([eski, n]) => ({ eski, n, ...nextClass(eski, son) }))
    .sort((a, b) => (a.mezun - b.mezun) || coll.compare(a.eski, b.eski));
}

/**
 * Planı öğrencilere uygular. plan satırında yeni (elle değiştirilmiş olabilir) ve mezun kullanılır.
 * yil: mezuniyet yılı etiketi ("2026"). Döner: değişen öğrenci kayıtları (yeni nesneler).
 */
export function applyRollover(students, plan, yil) {
  const by = new Map(plan.map((p) => [p.eski, p])), out = [];
  for (const s of students) {
    if (s.mezun) continue;
    const p = by.get(String(s.sinif || '').trim()); if (!p) continue;
    if (p.mezun) out.push({ ...s, mezun: yil, eskiSinif: s.sinif, sinif: `Mezun ${yil}` });
    else if (p.yeni !== (s.sinif || '')) out.push({ ...s, eskiSinif: s.sinif, sinif: p.yeni });
  }
  return out;
}

/** Plan denetimi: iki şubenin aynı yeni ada gitmesi ya da devam eden bir şubeyle çakışması uyarılır. */
export function planWarnings(plan) {
  const w = [], target = new Map();
  for (const p of plan) { if (p.mezun || !p.yeni) continue; if (target.has(p.yeni)) w.push(`${target.get(p.yeni)} ve ${p.eski} aynı şubeye (${p.yeni}) taşınıyor.`); else target.set(p.yeni, p.eski); }
  for (const p of plan) if (!p.mezun && !p.yeni) w.push(`${p.eski || '(şubesiz)'} için yeni şube adı boş.`);
  return w;
}

/** Arşivlenecek sınavlar: tarihi verilen günden önce olanlar (tarihsizler dahil edilmez). */
export const examsBefore = (exams, gun) => exams.filter((e) => e.tarih && e.tarih < gun);
