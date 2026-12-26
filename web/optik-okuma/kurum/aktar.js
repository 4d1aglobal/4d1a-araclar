// Başka bir optik okuyucunun (cihaz) ürettiği sabit sütunlu TXT/DAT dosyasını içe alma.
// Alan tanımı üç yoldan gelir: (1) "no:10 / kitapcik:1 / cevaplar:40" düzeni, (2) alan adı + başlangıç + uzunluk
// satırlarından oluşan FMT benzeri tanım, (3) dosyanın kendisinden otomatik tahmin. Saf hesap.
import { parseLayout } from '../logic.js';

// büyük harfli FMT adları (KITAPCIK, OGRENCI) için ı/i farkı yok sayılır
const low = (s) => String(s).toLocaleLowerCase('tr-TR').replace(/ı/g, 'i');
/** Alan adını türe çevirir. */
function kindOf(name, len) {
  const n = low(name);
  // T.C. kimlik no "no" ile, "okul adı" da "ad" ile karışmasın: önce atlanacak alanlar
  if (/(^|[^a-zçğöşü])t\.? ?c\.?($|[^a-zçğöşü])|kimlik/.test(n)) return 'atla';
  if (/kitap|booklet|(^|\s)t[üu]r[üu]?$/.test(n)) return 'kitapcik'; // "tür" sonda: "Türkçe" bir derstir
  if (/(^|\s)(no|numara|okul ?no|(öğr|ogr)(enci)? ?no)|number|numarasi/.test(n)) return 'no';
  if (/(okul|kurum|ders|sinav|dershane) ?(ad|isim)/.test(n)) return 'atla';
  if (/(^|[^a-zçğıöşü])(ad|isim|soyad|soyisim|name)|adsoyad/.test(n)) return 'ad';
  if (/sinif|şube|sube|class/.test(n)) return 'sinif';
  if (/(sinav|doğum|dogum|okuma|islem|işlem) ?tarih/.test(n) || (/^tarih$/.test(n) && (len === 6 || len === 8))) return 'atla'; // "Tarih" aynı zamanda ders adıdır
  if (/bos|boş|bosluk|filler|okul kodu|(^|\s)kod/.test(n)) return 'atla';
  return 'cevap'; // ders adları (Türkçe, Matematik…) ve "cevap" alanları
}

/** "no:10" düzenini başlangıç/uzunluk alanlarına çevirir. n: soru sayısı. */
export function fieldsFromLayout(text, n) {
  const L = parseLayout(text), out = []; let pos = 1;
  for (const x of L.fields) {
    const w = x.f === 'sabit' ? x.text.length : x.f === 'cevaplar' ? (x.w || n) : x.w;
    const kind = { no: 'no', no0: 'no', kitapcik: 'kitapcik', cevaplar: 'cevap' }[x.f] || 'atla';
    out.push({ kind, name: x.f, start: pos, len: w }); pos += w;
  }
  return { fields: out, errors: L.errors };
}

/** FMT benzeri tanım: her satırda bir alan adı ve iki tamsayı (başlangıç, uzunluk). Ayraç boşluk, virgül, noktalı virgül ya da sekme. */
export function fieldsFromDef(text) {
  const out = [], errors = [];
  String(text || '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim(); if (!line || /^[#;/]/.test(line)) return;
    const m = /^(.*?)[\s,;=:\t]+(\d+)[\s,;\t-]+(\d+)\s*$/.exec(line);
    if (!m || !m[1].trim()) { if (/\d/.test(line)) errors.push(`${i + 1}. satır anlaşılamadı: "${line}".`); return; }
    const start = +m[2], len = +m[3];
    if (start < 1 || len < 1 || len > 500) { errors.push(`${i + 1}. satırda başlangıç ya da uzunluk geçersiz.`); return; }
    out.push({ kind: kindOf(m[1], len), name: m[1].trim(), start, len });
  });
  return { fields: out, errors };
}

/** Dosyadaki satırlardan alanları tahmin eder: baştaki rakam bloğu numara, en uzun A–E/boşluk bloğu cevaplar. n: sınavın soru sayısı (biliniyorsa). */
export function guessFields(lines, n = 0) {
  lines = lines.filter((l) => l.trim()); if (!lines.length) return [];
  const W = Math.max(...lines.map((l) => l.length)), cls = [];
  for (let c = 0; c < W; c++) {
    let dig = 0, ans = 0, sp = 0, other = 0;
    for (const l of lines) { const ch = l[c] || ' '; if (/\d/.test(ch)) dig++; else if (/[A-Ea-e*]/.test(ch)) ans++; else if (ch === ' ') sp++; else other++; }
    cls.push(other > lines.length * 0.05 ? 'x' : dig > 0 && dig + sp === lines.length ? 'd' : ans > 0 && ans + sp === lines.length ? 'a' : sp === lines.length ? ' ' : 'x');
  }
  const runs = []; let i = 0;
  while (i < W) { let j = i; while (j < W && cls[j] === cls[i]) j++; runs.push({ t: cls[i], s: i, e: j }); i = j; }
  const out = [];
  const dRun = runs.find((r) => r.t === 'd');
  if (dRun) out.push({ kind: 'no', name: 'Öğrenci no', start: dRun.s + 1, len: dRun.e - dRun.s });
  // cevap bloğu: aralarında kısa boşluk olan a-blokları birleştir
  let best = null;
  for (let k = 0; k < runs.length; k++) {
    if (runs[k].t !== 'a' || runs[k].e - runs[k].s === 1) continue; // tek sütun cevap bloğu başlatmaz (kitapçık olabilir)
    let s = runs[k].s, e = runs[k].e, m = k + 1;
    while (m + 1 < runs.length && runs[m].t === ' ' && runs[m + 1].t === 'a') { e = runs[m + 1].e; m += 2; }
    if (!best || e - s > best.e - best.s) best = { s, e };
  }
  if (best) {
    // kitapçık harfi cevaplara bitişikse blok sınavdan bir uzun çıkar; ayrılmazsa bütün cevaplar bir soru kayardı
    if (n && best.e - best.s === n + 1 && lines.every((l) => /[A-D]/.test(l[best.s] || ''))) { out.push({ kind: 'kitapcik', name: 'Kitapçık', start: best.s + 1, len: 1 }); best.s++; }
    // tek sütunluk A/B bloğu cevap bloğunun hemen önündeyse kitapçık türüdür
    const pre = runs.find((r) => r.t === 'a' && r.e - r.s === 1 && r.e <= best.s && best.s - r.e <= 3 && r.s !== best.s);
    if (pre && best.e - best.s > 3) out.push({ kind: 'kitapcik', name: 'Kitapçık', start: pre.s + 1, len: 1 });
    out.push({ kind: 'cevap', name: 'Cevaplar', start: best.s + 1, len: best.e - best.s });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Tek satırı alanlara göre çözer. Döner: { no, ad, sinif, booklet, answers (A–E, boşluk, *) }. */
export function parseLine(line, fields, n) {
  const take = (f) => line.substr(f.start - 1, f.len);
  const r = { no: '', ad: '', sinif: '', booklet: '', answers: '' };
  for (const f of fields.slice().sort((a, b) => a.start - b.start)) {
    const v = take(f);
    if (f.kind === 'no') {
      // ortadaki boş ya da okunamamış hane atılıp numara kısaltılmaz: "1 05" 105 numaralı öğrenciye yazılmasın
      const t = v.trim(); if (/^\d+$/.test(t)) r.no = t.replace(/^0+(?=\d)/, ''); else r.noHata = t;
    }
    else if (f.kind === 'ad') r.ad = `${r.ad} ${v.trim()}`.trim(); // ad ve soyad ayrı alanlardaysa birleşir
    else if (f.kind === 'sinif') r.sinif = v.trim();
    else if (f.kind === 'kitapcik') { const b = v.trim().toUpperCase(); r.booklet = /^[A-D]$/.test(b) ? b : ''; }
    else if (f.kind === 'cevap') r.answers += v.padEnd(f.len, ' ').toUpperCase().replace(/[^A-E* ]/g, '*');
  }
  r.answers = r.answers.slice(0, n).padEnd(n, ' ');
  return r;
}

/** Bütün dosyayı çözer. Numarası okunamayan satırlar hata listesine düşer. */
export function parseDat(text, fields, n) {
  const out = [], errors = [];
  String(text).split(/\r?\n/).forEach((l, i) => {
    if (!l.trim()) return;
    const r = parseLine(l, fields, n);
    if (!r.no) { errors.push(r.noHata ? `${i + 1}. satırda numara tam okunmamış ("${r.noHata}").` : `${i + 1}. satırda öğrenci numarası yok.`); return; }
    out.push(r);
  });
  return { list: out, errors };
}

/* ---------- dışa aktarım: sabit sütunlu TXT/DAT ---------- */
/** Hazır sütun düzenleri (kurumun otomasyonu hangi düzeni bekliyorsa ona göre seçilir ya da elle yazılır). */
export const EXPORT_PRESETS = [
  { id: 'basit', ad: 'Numara, kitapçık, cevaplar', duzen: 'no:10\nkitapcik:1\ncevaplar' },
  { id: 'tam', ad: 'Sıfırlı numara, ad, şube, kitapçık, cevaplar', duzen: 'no0:6\nad:20\nsinif:4\nkitapcik:1\ncevaplar' },
  { id: 'sirali', ad: 'Sıra, numara, ad, cevaplar', duzen: 'sira:4\nno:10\nad:25\ncevaplar' },
  { id: 'net', ad: 'Numara, ad, şube, toplam doğru, yanlış, boş, net', duzen: 'no:10\nad:25\nsinif:5\ndogru:4\nyanlis:4\nbos:4\nnet:7' },
];
// Windows-1254 (Türkçe) karşılıkları: eski otomasyon programlarının çoğu bu kodlamayı bekler.
const CP1254 = { 'Ç': 0xC7, 'ç': 0xE7, 'Ğ': 0xD0, 'ğ': 0xF0, 'İ': 0xDD, 'ı': 0xFD, 'Ö': 0xD6, 'ö': 0xF6, 'Ş': 0xDE, 'ş': 0xFE, 'Ü': 0xDC, 'ü': 0xFC, 'Â': 0xC2, 'â': 0xE2, 'Î': 0xCE, 'î': 0xEE, 'Û': 0xDB, 'û': 0xFB };
/** Metni Windows-1254 baytlarına çevirir; karşılığı olmayan karakter "?" olur (satır genişliği korunur). */
export function encode1254(text) {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], c = ch.charCodeAt(0);
    out[i] = c < 0x80 ? c : (CP1254[ch] ?? 0x3F);
  }
  return out;
}
