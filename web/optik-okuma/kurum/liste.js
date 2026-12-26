// Başka bir yazılımdan alınan öğrenci listesi: sütunların bulunması ya da elle eşlenmesi, sayfa sayfa şube listeleri,
// 6 haneden uzun numaralar. Saf hesap; kayıt kuralları analiz.js studentsFromRows'tadır.
import { studentsFromRows, studentColumns } from './analiz.js';

const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
/** Eşlenebilen alanlar; baslik: studentsFromRows'un tanıdığı başlık. */
export const COLS = [
  { k: 'no', ad: 'Öğrenci no', baslik: 'No' }, { k: 'ad', ad: 'Ad soyad (ya da ad)', baslik: 'Ad' }, { k: 'soyad', ad: 'Soyad (ayrı sütundaysa)', baslik: 'Soyad' },
  { k: 'sinif', ad: 'Sınıf / şube', baslik: 'Sınıf' }, { k: 'sube', ad: 'Şube (ayrı sütundaysa)', baslik: 'Şube' }, { k: 'tel', ad: 'Veli telefonu', baslik: 'Veli Telefonu' },
  { k: 'dip', baslik: 'Diploma Notu' }, { k: 'yer', baslik: 'Önceki Yıl Yerleşti' },
];

/** T.C. kimlik numarası mı (sağlama haneleriyle)? Böyle bir değer panele alınmaz (gereksiz kişisel veri). */
export function tcMi(v) {
  if (!/^[1-9]\d{10}$/.test(v)) return false;
  const d = Array.from(v, Number), t = d.slice(0, 9), tek = t.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0), cift = t.filter((_, i) => i % 2).reduce((a, b) => a + b, 0);
  return (((tek * 7 - cift) % 10) + 10) % 10 === d[9] && d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}

/** "9. Sınıf / A Şubesi" gibi liste başlığından şube ("9-A"); yoksa ''. */
export function subeOf(row) {
  const m = /(?:^|\D)(\d{1,2})\s*\.?\s*s[ıi]n[ıi]f[ıi]?\s*[/-]\s*([A-ZÇĞİÖŞÜ]{1,2})(?![A-Za-zÇĞİÖŞÜçğıöşü])/i.exec(norm((row || []).join(' ')));
  return m ? `${m[1]}-${m[2].toLocaleUpperCase('tr-TR')}` : '';
}

/** Başlık satırı ve sütunlar. Döner: { bas (ilk öğrenci satırı), cols, tanindi }. Başlık bulunamazsa içerikten tahmin edilir. */
export function findColumns(rows) {
  for (let i = 0; i < Math.min(rows.length, 20); i++) { const c = studentColumns(rows[i]); if (c.no >= 0 && c.ad >= 0) return { bas: i + 1, cols: c, tanindi: true }; }
  // başlık ve kurum adı satırları oranları bozmasın: örnek, içinde sayı hücresi olan ilk satırdan başlar
  const ilk = Math.max(0, rows.findIndex((r) => r.some((x) => /^\d+$/.test(norm(x))))), ornek = rows.slice(ilk, ilk + 200);
  const W = Math.max(0, ...ornek.map((r) => r.length)), cols = { no: -1, ad: -1, soyad: -1, sinif: -1, sube: -1, tel: -1, dip: -1, yer: -1 };
  const share = (c, re) => { const v = ornek.map((r) => norm(r[c])).filter(Boolean); return v.length ? v.filter((x) => re.test(x)).length / v.length : 0; };
  const uniq = (c) => { const v = ornek.map((r) => norm(r[c])).filter(Boolean); return new Set(v).size / (v.length || 1); };
  // sıra numarası sütunu (1, 2, 3 …) öğrenci numarası sanılmasın
  const seq = (c) => { const v = ornek.map((r) => norm(r[c])).filter((x) => /^\d+$/.test(x)); return v.length > 2 && v.every((x, i) => !i || +x === +v[i - 1] + 1) && +v[0] === 1; };
  const all = Array.from({ length: W }, (_, c) => c), used = () => Object.values(cols), pick = (fn) => all.find((c) => !used().includes(c) && fn(c)) ?? -1;
  const noOk = (c) => share(c, /^\d{1,10}$/) >= 0.7 && uniq(c) > 0.9;
  cols.tel = pick((c) => share(c, /^(\+?90|0)?\s*\(?5\d\d\)?[\s\d]{7,}$/) >= 0.6);
  cols.no = pick((c) => noOk(c) && !seq(c)); if (cols.no < 0) cols.no = pick(noOk);
  cols.sinif = pick((c) => share(c, /^\d{1,2}\s*[-/. ]?\s*[A-ZÇĞİÖŞÜ]{1,2}$/i) >= 0.6);
  const word = /^[A-Za-zÇĞİÖŞÜçğıöşüâîû'.\- ]{2,}$/;
  cols.ad = pick((c) => share(c, /^\S{2,}(\s+\S{2,})+$/) >= 0.6 && share(c, word) >= 0.8);
  if (cols.ad < 0) { cols.ad = pick((c) => share(c, word) >= 0.7 && uniq(c) > 0.3); if (cols.ad >= 0) cols.soyad = pick((c) => c > cols.ad && share(c, word) >= 0.7); }
  const bas = cols.no >= 0 ? rows.findIndex((r) => /^\d+$/.test(norm(r[cols.no]))) : 0;
  return { bas: Math.max(0, bas), cols, tanindi: false };
}

/** Aynı düzendeki dosya yeniden geldiğinde eşlemeyi hatırlamak için imza: öğrencilerden önceki başlık satırı ve sütun sayısı. Öğrenci bilgisi girmez. */
export function signature(rows, bas) {
  const h = bas > 0 ? (rows[bas - 1] || []).map(norm) : [];
  // başlık satırında rakam ağırlıklı hücre varsa bu bir veri satırıdır; imzaya kişisel veri yazılmaz
  if (h.filter(Boolean).length < 2 || h.some((c) => /^\d+$|\d{3,}/.test(c))) return '';
  return h.join('|').slice(0, 300);
}

/**
 * Eşlenen sütunlardan öğrenci kayıtları. m: { bas, cols, sube (hepsinin şubesi), uzun: 'son6' | '' }.
 * 6 haneden uzun numara formda kodlanamaz: 'son6' seçilirse son 6 hane öğrenci numarası olur, tamamı `disNo`da saklanır.
 * Döner: { list, errors, uzun (uzun numaralı satır sayısı), tc (T.C. kimlik no görünümlü satır sayısı) }.
 */
export function studentsFromMap(rows, m) {
  const c = m.cols, dis = new Map(), title = new Map(), errors = [], out = [COLS.map((x) => x.baslik)];
  const at = (r, k) => (c[k] >= 0 ? norm(r[c[k]]) : ''), head = m.bas > 0 ? JSON.stringify((rows[m.bas - 1] || []).map(norm)) : '';
  let sube = '', uzun = 0, tc = 0;
  for (let i = 0; i < Math.min(m.bas, rows.length); i++) sube = subeOf(rows[i]) || sube;
  // out[i + 1] ↔ rows[i]: hata iletilerindeki satır numaraları sonda bir geri alınır
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || [], bos = () => out.push([]);
    if (i < m.bas) { bos(); continue; }
    const t = subeOf(r); if (t && !(/^\d+$/.test(at(r, 'no')) && at(r, 'ad'))) { sube = t; bos(); continue; }
    if ((head && JSON.stringify(r.map(norm)) === head) || (!at(r, 'no') && !at(r, 'ad'))) { bos(); continue; } // yinelenen başlık, ara satır
    let no = at(r, 'no').replace(/\.0$/, '');
    if (tcMi(no)) { tc++; errors.push(`${i + 1}. satır: T.C. kimlik numarası öğrenci numarası olarak alınmaz.`); bos(); continue; }
    if (/^\d{7,20}$/.test(no)) {
      uzun++;
      if (m.uzun === 'son6') { const k = no.slice(-6).replace(/^0+(?=\d)/, ''); if (dis.has(k) && dis.get(k) !== no) { errors.push(`${i + 1}. satır: ${no} ile ${dis.get(k)} numaralarının son 6 hanesi aynı; bu öğrenciye elle numara verin.`); bos(); continue; } dis.set(k, no); no = k; }
    }
    if (c.sinif < 0 && c.sube < 0) title.set(no, m.sube || sube);
    out.push(COLS.map((x) => (x.k === 'no' ? no : at(r, x.k))));
  }
  const geri = (s) => s.replace(/^(\d+)\. satır/, (_, n) => `${n - 1}. satır`).replace(/(\d+)\. satırda da var/, (_, n) => `${n - 1}. satırda da var`);
  const res = studentsFromRows(out);
  const list = res.list.map((s) => ({ ...s, ...(title.has(s.no) ? { sinif: title.get(s.no) } : {}), ...(dis.has(s.no) ? { disNo: dis.get(s.no) } : {}) }));
  return { list, errors: [...errors, ...res.errors.map(geri)], uzun, tc };
}

/** Birden çok sayfanın listesini birleştirir; aynı numara ikinci sayfada yeniden geçerse ilk kayıt kalır ve bildirilir. */
export function joinLists(parts) {
  const seen = new Map(), list = [], errors = [], ek = parts.length > 1;
  for (const p of parts) {
    errors.push(...p.errors.map((e) => (ek ? `${p.ad}: ${e}` : e)));
    for (const s of p.list) { if (seen.has(s.no)) errors.push(`${p.ad}: ${s.no} numarası "${seen.get(s.no)}" sayfasında da var; ilki alındı.`); else { seen.set(s.no, p.ad); list.push(s); } }
  }
  return { list, errors };
}

/** Listenin paneldeki kayıtlarla farkı: adı değişen numaralar ve dosyadaki şubelerde olup dosyada geçmeyen öğrenciler. */
export function compareLists(list, students) {
  const low = (s) => norm(s).toLocaleLowerCase('tr-TR'), byNo = new Map(students.map((s) => [s.no, s])), nos = new Set(list.map((s) => s.no)), sub = new Set(list.map((s) => s.sinif).filter(Boolean));
  return {
    adDegisen: list.filter((s) => byNo.has(s.no) && low(byNo.get(s.no).ad) !== low(s.ad)).map((s) => ({ no: s.no, eski: byNo.get(s.no).ad, yeni: s.ad })),
    eksik: students.filter((s) => !s.mezun && sub.has(s.sinif) && !nos.has(s.no)),
  };
}
