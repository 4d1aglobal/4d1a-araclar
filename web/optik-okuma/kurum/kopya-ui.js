// Analiz sekmesi → Ortak yanlış incelemesi. Hesap bu bilgisayarda yapılır; liste hiçbir yere gönderilmez.
import { showError, friendlyError, loadScript, downloadBlob } from '../../assets/js/ba.js';
import * as DB from './db.js';
import { sheetOf } from './excel.js';
import { evaluate } from './analiz.js';
import { commonWrong } from './kopya.js';

const $ = (id) => document.getElementById(id);
const VENDOR = new URL('../../vendor/', import.meta.url).href;
const fail = (err) => { console.error(err); showError($('kp-error'), friendlyError(err)); };
const TR = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
const fileSafe = (s) => String(s).toLocaleLowerCase('tr-TR').replace(/[çğıöşüâîû]/g, (c) => TR[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sinav';
const f1 = (v) => Number(v).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
let last = null;

function clear() { last = null; $('an-cw-rows').textContent = ''; $('an-cw-info').textContent = ''; $('an-cw-xlsx').hidden = true; }

async function run() {
  const exId = $('an-exam').value; if (!exId) { $('an-cw-info').textContent = 'Önce bir sınav seçin.'; return; }
  const [students, ex] = await Promise.all([DB.all('ogrenci'), DB.get('sinav', +exId)]);
  if (!ex) return;
  const byNo = new Map(students.map((s) => [s.no, s]));
  const rows = (await DB.byExam(ex.id)).map((r) => ({ ...r, ev: evaluate(ex, r, null) }));
  const sameHall = $('an-cw-salon').checked && !!ex.salon;
  const res = commonWrong(ex, rows, { plan: ex.salon, minOrtak: +$('an-cw-min').value, sameHall });
  const label = (no) => { const s = byNo.get(no); return s && s.ad ? `${s.ad} (${no})` : String(no).startsWith('?') ? 'numarası okunamayan kâğıt' : String(no); };
  const where = (p) => { if (!ex.salon) return '–'; const A = ex.salon.atama || {}, a = A[p.a], b = A[p.b]; if (!a || !b) return 'planda yok'; const h = ex.salon.salonlar; return p.ayniSalon ? `${h[a[0]].ad}, sıra ${a[1]} ve ${b[1]}` : `${h[a[0]].ad} / ${h[b[0]].ad}`; };
  last = { ex, list: res.pairs.map((p) => ({ ...p, adA: label(p.a), adB: label(p.b), yer: where(p) })) };
  const tb = $('an-cw-rows'); tb.textContent = '';
  for (const p of last.list) {
    const tr = document.createElement('tr');
    [p.adA, p.adB, p.yer, p.ortak, f1(p.beklenen), p.bos, p.seviye + (p.ayniSalon && p.mesafe != null && p.mesafe <= 2 ? ' · yakın oturuyor' : '')].forEach((t, i) => { const td = document.createElement('td'); td.textContent = t; if (i >= 3 && i <= 5) td.className = 'n'; if (i === 6 && p.seviye !== 'dikkat') td.className = 'kp-flag'; tr.append(td); });
    tb.append(tr);
  }
  const booklNote = ex.booklet && !ex.sira ? ' Kitapçıklar panelde hazırlanmadığı için yalnızca A kitapçığı kâğıtları karşılaştırıldı.' : '';
  $('an-cw-info').textContent = res.n < 3 ? 'İnceleme için en az 3 puanlanmış kâğıt gerekiyor.'
    : last.list.length ? `${res.n} kâğıt, ${res.q} soru karşılaştırıldı: ${res.toplam} çift beklenenden belirgin biçimde çok ortak yanlış paylaşıyor${res.toplam > last.list.length ? ` (ilk ${last.list.length} gösteriliyor)` : ''}.${booklNote}`
      : `${res.n} kâğıt, ${res.q} soru karşılaştırıldı: beklenenden belirgin biçimde çok ortak yanlış paylaşan çift yok.${booklNote}`;
  $('an-cw-xlsx').hidden = !last.list.length;
}

$('an-cw-run').addEventListener('click', async () => { const b = $('an-cw-run'); b.disabled = true; $('an-cw-info').textContent = 'Kâğıtlar karşılaştırılıyor…'; await new Promise((r) => setTimeout(r, 30)); try { await run(); } catch (e) { fail(e); } finally { b.disabled = false; } });
$('an-cw-xlsx').addEventListener('click', async () => {
  if (!last) return;
  try {
    await loadScript(`${VENDOR}xlsx@0.20.3/xlsx.full.min.js`);
    const X = window.XLSX, wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, sheetOf(X, [['1. öğrenci', '2. öğrenci', 'Salon / sıra', 'Ortak yanlış', 'Beklenen', 'Aynı boş', 'z', 'Değerlendirme'], ...last.list.map((p) => [p.adA, p.adB, p.yer, p.ortak, Math.round(p.beklenen * 10) / 10, p.bos, Math.round(p.z * 10) / 10, p.seviye])]), 'Ortak yanlış');
    downloadBlob(new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `ortak-yanlis-${fileSafe(last.ex.ad)}.xlsx`);
  } catch (e) { fail(e); }
});
$('an-exam').addEventListener('change', clear);
window.addEventListener('kp-reload', clear);
