// Kurum yazılımına verilecek dosyanın sütun düzeni: alan listesi, satır üretimi ve düzenin FMT tanımından ya da
// örnek dosyadan çıkarılması. Metin biçimi tek sınav sayfasındaki düzenin (logic.js parseLayout) üst kümesidir. Saf hesap.

/** Düzende kullanılabilen alanlar. w: önerilen genişlik. ders: her ders için ayrı yazılır (net1, net2 …). say: sayı, sığmazsa kesilmez. */
export const FIELDS = [
  { f: 'no', ad: 'Öğrenci no', w: 10, say: true },
  { f: 'no0', ad: 'Öğrenci no (başı sıfırlı)', w: 6, say: true },
  { f: 'kurumno', ad: 'Kurum yazılımındaki no', w: 12, say: true },
  { f: 'ad', ad: 'Ad soyad', w: 20 },
  { f: 'isim', ad: 'Ad (soyadsız)', w: 15 },
  { f: 'soyisim', ad: 'Soyad', w: 15 },
  { f: 'sinif', ad: 'Şube', w: 4 },
  { f: 'kitapcik', ad: 'Kitapçık (A, B…)', w: 1 },
  { f: 'kitapcikno', ad: 'Kitapçık (1, 2…)', w: 1, say: true },
  { f: 'cevaplar', ad: 'Bütün cevaplar', w: 0 },
  { f: 'ders', ad: 'Dersin cevapları', w: 0, ders: true },
  { f: 'dogru', ad: 'Doğru', w: 3, say: true, ders: true, toplam: true },
  { f: 'yanlis', ad: 'Yanlış', w: 3, say: true, ders: true, toplam: true },
  { f: 'bos', ad: 'Boş', w: 3, say: true, ders: true, toplam: true },
  { f: 'net', ad: 'Net', w: 7, say: true, ders: true, toplam: true },
  { f: 'puan', ad: 'Puan (yaklaşık)', w: 7, say: true },
  { f: 'derece', ad: 'Kurum sırası', w: 4, say: true },
  { f: 'tarih', ad: 'Sınav tarihi', w: 8 },
  { f: 'sira', ad: 'Satır sırası', w: 4, say: true },
  { f: 'bosluk', ad: 'Boşluk', w: 1 },
  { f: 'sabit', ad: 'Sabit metin', w: 0 },
];
const DEF = new Map(FIELDS.map((x) => [x.f, x]));
/** Genişliği boş bırakılabilen alanlar (içeriği kadar yer tutar). */
const FREE = new Set(['cevaplar', 'ders']);
const TR = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'C', Ğ: 'G', İ: 'I', Ö: 'O', Ş: 'S', Ü: 'U', â: 'a', î: 'i', û: 'u', Â: 'A', Î: 'I', Û: 'U' };
export const trSiz = (s) => String(s).replace(/[çğıöşüÇĞİÖŞÜâîûÂÎÛ]/g, (c) => TR[c]);

/** Biçim ayarlarının varsayılanı: eski kayıtlarda bu alanlar yoktur, davranış değişmez. */
export const OPTS = { ayrac: '', bos: ' ', cift: '*', ondalik: ',', ascii: false, baslik: false };

/** Metin düzeni → alanlar. Her satır "alan:genişlik"; ders alanlarında ders sırası ada eklenir ("net2:6"). Döner: { fields: [{ f, w, s?, text? }], errors }. */
export function parseDuzen(text) {
  const fields = [], errors = [];
  String(text || '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim(); if (!line) return;
    const m = /^([a-zçğıöşü]+)(\d*)\s*(?::\s*(.*))?$/i.exec(line);
    let f = m ? trSiz(m[1].toLocaleLowerCase('tr-TR')) : '', s = m ? m[2] : '';
    if (f === 'sube') f = 'sinif';
    if (f === 'no' && s === '0') { f = 'no0'; s = ''; }
    const d = DEF.get(f);
    if (!d || (s && !(d.ders && +s >= 1 && +s <= 40)) || (d.ders && !d.toplam && !s)) { errors.push(`${i + 1}. satır anlaşılamadı: "${line}".`); return; }
    const arg = m[3] === undefined ? '' : m[3];
    if (f === 'sabit') { fields.push({ f, text: arg }); return; }
    const w = arg === '' ? (FREE.has(f) ? 0 : /^kitapcik/.test(f) ? 1 : NaN) : /^\d+$/.test(arg.trim()) ? +arg : NaN;
    if (!(w >= 0) || w > 500 || (!w && !FREE.has(f))) { errors.push(`${i + 1}. satırda genişlik geçersiz: "${line}".`); return; }
    fields.push({ f, w, ...(s ? { s: +s } : {}) });
  });
  return { fields, errors };
}
/** Alanlar → metin düzeni. */
export const duzenText = (fields) => fields.map((x) => (x.f === 'sabit' ? `sabit:${x.text || ''}` : `${x.f}${x.s || ''}${x.w ? `:${x.w}` : ''}`)).join('\n');

/** Alanın ekranda ve başlık satırında görünen adı. */
export function fieldName(x, exam) {
  const d = DEF.get(x.f), sec = x.s ? ((exam && exam.sections) || [])[x.s - 1] : null;
  if (!x.s) return x.f === 'sabit' ? x.text || 'Sabit' : d.ad;
  return `${sec ? sec.name : `${x.s}. ders`}${x.f === 'ders' ? '' : ` ${d.ad.toLocaleLowerCase('tr-TR')}`}`;
}

const upper = (s) => String(s || '').toLocaleUpperCase('tr-TR').replace(/\s+/g, ' ').trim();
/** Tek hücrenin değeri (doldurma ve kesme yapılmamış). rec: sonuç satırı + { disNo }. */
function valueOf(x, rec, idx, exam, o) {
  const ev = rec.ev && rec.ev.ok ? rec.ev : null, t = x.s ? ev && ev.secs[x.s - 1] : ev;
  const num = (v) => (v == null || !Number.isFinite(v) ? '' : String(Math.round(v * 100) / 100).replace('.', o.ondalik));
  const ans = (s) => Array.from(s, (c) => (c === ' ' ? o.bos : c === '*' ? o.cift : c)).join('');
  // eşleşmemiş kâğıdın geçici numarası ("?…#…") yazılmaz: rakamları ayıklanınca gerçek bir numaraya benzeyebilir
  const no = rec.eslesmedi || /\D/.test(rec.no || '') ? '' : String(rec.no || '');
  const parts = upper(rec.ad).split(' '), L = /^[A-D]$/.test(rec.booklet || '') ? rec.booklet : '';
  const full = String(rec.answers || '').padEnd((exam && exam.n) || 0, ' ');
  switch (x.f) {
    case 'no': case 'no0': return no;
    case 'kurumno': return no ? String(rec.disNo || no) : '';
    case 'ad': return upper(rec.ad);
    case 'isim': return parts.length > 1 ? parts.slice(0, -1).join(' ') : parts[0];
    case 'soyisim': return parts.length > 1 ? parts[parts.length - 1] : '';
    case 'sinif': return String(rec.sinif || '').trim();
    case 'kitapcik': return L;
    case 'kitapcikno': return L ? String('ABCD'.indexOf(L) + 1) : '';
    case 'cevaplar': return ans(full);
    case 'ders': { const sec = ((exam && exam.sections) || [])[x.s - 1]; return sec ? ans(full.slice(sec.from - 1, sec.to)) : ''; }
    case 'dogru': return t ? num(t.D) : '';
    case 'yanlis': return t ? num(t.Y) : '';
    case 'bos': return t ? num(t.B) : '';
    case 'net': return t ? num(t.net) : '';
    case 'puan': return ev ? num(ev.puan) : '';
    case 'derece': return rec.sira && !rec.eslesmedi ? String(rec.sira) : '';
    case 'tarih': { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec((exam && exam.tarih) || ''); return !m ? '' : x.w >= 10 || o.ayrac ? `${m[3]}.${m[2]}.${m[1]}` : x.w < 8 ? `${m[3]}${m[2]}${m[1].slice(2)}` : `${m[3]}${m[2]}${m[1]}`; }
    case 'sira': return String(idx);
    case 'sabit': return x.text || '';
    default: return '';
  }
}
const ZERO = new Set(['no0', 'sira']), LEFT = new Set(['no', 'kurumno', 'kitapcikno']);
function fixed(x, v) {
  if (x.f === 'sabit') return v;
  const w = x.w || v.length;
  if (v.length > w) return DEF.get(x.f).say ? '#'.repeat(w) : v.slice(0, w);
  return DEF.get(x.f).say && !LEFT.has(x.f) ? v.padStart(w, v && ZERO.has(x.f) ? '0' : ' ') : v.padEnd(w, ' ');
}
const quote = (v, sep) => (v.includes(sep) || /["\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/**
 * Bütün satırlar. Döner: { lines, header (ayraçlı dosyada başlık satırı ya da ''), errors, notes }.
 * Sayı alanı genişliğine sığmıyorsa kesilmez (1042 → "104" başka öğrencinin numarası olurdu): errors'a yazılır, dosya verilmemelidir.
 */
export function buildLines(fields, rows, exam, opts) {
  const o = { ...OPTS, ...opts }, errors = [], notes = [], over = new Map(), secN = ((exam && exam.sections) || []).length, conv = (v) => (o.ascii ? trSiz(v) : v);
  const lines = rows.map((r, i) => {
    const vals = fields.map((x) => {
      const v = conv(valueOf(x, r, i + 1, exam, o));
      if (!o.ayrac && x.w && DEF.get(x.f).say && v.length > x.w) { const k = over.get(x) || { n: 0, len: 0 }; k.n++; k.len = Math.max(k.len, v.length); over.set(x, k); }
      return v;
    });
    if (!o.ayrac) return fields.map((x, k) => fixed(x, vals[k])).join('');
    return fields.map((x, k) => ({ x, v: x.f === 'no0' && vals[k] ? vals[k].padStart(x.w, '0') : vals[k] })).filter((c) => c.x.f !== 'bosluk').map((c) => quote(c.v, o.ayrac)).join(o.ayrac);
  });
  for (const [x, k] of over) errors.push(`"${fieldName(x, exam)}" alanı ${x.w} karakter, ama ${k.n} satırda ${k.len} karakter gerekiyor. Genişliği artırın.`);
  const eksik = [...new Set(fields.filter((x) => x.s > secN).map((x) => x.s))];
  if (exam && eksik.length) errors.push(`Bu sınavda ${eksik.join(', ')}. ders tanımlı değil (${secN} ders var).`);
  // cevaplar: alan sınavdan darsa yalnızca ilk sorular yazılır; bilerek de yapılabilir, engellenmez ama söylenir
  if (exam && !o.ayrac) for (const x of fields) {
    const sec = x.f === 'ders' ? (exam.sections || [])[x.s - 1] : null, n = x.f === 'cevaplar' ? exam.n : sec ? sec.to - sec.from + 1 : 0;
    if (x.w && n > x.w) notes.push(`"${fieldName(x, exam)}" alanına ${n} sorunun ilk ${x.w} tanesi yazılıyor.`);
  }
  const header = o.ayrac && o.baslik ? fields.filter((x) => x.f !== 'bosluk').map((x) => quote(conv(fieldName(x, exam)), o.ayrac)).join(o.ayrac) : '';
  return { lines, header, errors, notes };
}

/** Sabit sütunlu düzende her alanın başlangıç ve bitiş sütunu (1'den). */
export function columnsOf(fields, exam) {
  let pos = 1;
  return fields.map((x) => {
    const sec = x.f === 'ders' ? ((exam && exam.sections) || [])[x.s - 1] : null;
    const w = x.f === 'sabit' ? (x.text || '').length : x.w || (x.f === 'cevaplar' ? (exam && exam.n) || 0 : sec ? sec.to - sec.from + 1 : 0);
    const c = { from: pos, to: pos + w - 1 }; pos += w; return c;
  });
}

/**
 * Kurum yazılımının alan tanımından (aktar.js fieldsFromDef / guessFields çıktısı) dışa aktarım düzeni.
 * Aradaki tanınmayan sütunlar boşluk olarak korunur. Döner: { fields, errors, notes }.
 */
export function duzenFromFields(list, exam) {
  const src = list.slice().sort((a, b) => a.start - b.start), out = [], errors = [], notes = []; let pos = 1, ders = 0;
  const cevap = src.filter((x) => x.kind === 'cevap').length, secN = ((exam && exam.sections) || []).length;
  const soyadVar = src.some((x) => x.kind === 'ad' && /^soy/i.test(x.name)), skipped = [];
  for (const x of src) {
    if (x.start < pos) { errors.push(`"${x.name}" alanı bir önceki alanla çakışıyor (${x.start}. sütun).`); continue; }
    if (x.start > pos) out.push({ f: 'bosluk', w: x.start - pos });
    pos = x.start + x.len;
    if (x.kind === 'no') out.push({ f: x.sifirli ? 'no0' : 'no', w: x.len });
    else if (x.kind === 'ad') out.push({ f: /^soy/i.test(x.name) ? 'soyisim' : soyadVar ? 'isim' : 'ad', w: x.len });
    else if (x.kind === 'sinif' || x.kind === 'kitapcik') out.push({ f: x.kind, w: x.len });
    else if (x.kind === 'cevap') out.push(cevap === 1 ? { f: 'cevaplar', w: x.len } : { f: 'ders', s: ++ders, w: x.len });
    else { out.push({ f: 'bosluk', w: x.len }); skipped.push(x.name); }
  }
  if (skipped.length) notes.push(`Boşluk bırakılan alanlar: ${skipped.join(', ')}. Yazılımınız bu alanları istiyorsa sabit metinle doldurun.`);
  if (cevap > 1 && cevap !== secN) notes.push(`Tanımda ${cevap} ders, bu sınavda ${secN} ders var; ders sırasını kontrol edin.`);
  else if (cevap > 1) notes.push('Dersler sınavdaki sırayla eşlendi; ders sırasını kontrol edin.');
  return { fields: out, errors, notes };
}

/** Paylaşılan düzen dosyası (öğrenci bilgisi içermez). Bozuksa hata fırlatır; yalnız bilinen ayarlar alınır. */
export const DOSYA = '4d1a-optik-aktarim-duzeni';
export function readDuzenFile(text) {
  let d; try { d = JSON.parse(text); } catch { d = null; }
  if (!d || d.tur !== DOSYA || !Array.isArray(d.duzenler)) throw new Error('Bu dosya bir aktarım düzeni dosyası değil.');
  const list = d.duzenler.map(cleanDuzen).filter(Boolean);
  if (!list.length) throw new Error('Dosyada geçerli bir sütun düzeni yok.');
  return list;
}
export function cleanDuzen(x) {
  if (!x || typeof x.ad !== 'string' || !x.ad.trim() || typeof x.duzen !== 'string') return null;
  const L = parseDuzen(x.duzen); if (L.errors.length || !L.fields.length) return null;
  const one = (v, d) => (typeof v === 'string' && v.length === 1 ? v : d);
  return { ad: x.ad.trim().slice(0, 40), duzen: x.duzen, enc: x.enc === 'utf8' ? 'utf8' : '1254', ayrac: [';', ',', '\t', '|'].includes(x.ayrac) ? x.ayrac : '', bos: one(x.bos, ' '), cift: one(x.cift, '*'), ondalik: x.ondalik === '.' ? '.' : ',', ascii: !!x.ascii, baslik: !!x.baslik };
}
