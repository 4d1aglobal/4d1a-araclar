// Sonuçlar sekmesi → YKS birleşik sonuç: TYT ve AYT oturumlarını öğrenci numarasıyla birleştirir. Hesap bu bilgisayarda.
import { showError, friendlyError, loadScript, downloadBlob } from '../../assets/js/ba.js';
import * as DB from './db.js';
import { evaluate } from './analiz.js';
import { combineSessions } from './yks.js';

const $ = (id) => document.getElementById(id);
const VENDOR = new URL('../../vendor/', import.meta.url).href;
const coll = new Intl.Collator('tr', { numeric: true });
const fail = (err) => { console.error(err); showError($('kp-error'), friendlyError(err)); };
const f2 = (v) => (v == null ? '–' : Number(v).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const AYT = ['mat', 'fizik', 'kimya', 'biyoloji', 'edebiyat', 'tarih1', 'cografya1', 'tarih2', 'cografya2', 'felsefe', 'din'];
const FIELDS = { say: 'SAY', ea: 'EA', soz: 'SÖZ', tyt: 'TYT' };
let P = null, last = null;

const isTyt = (e) => e.sablon === 'tyt' || e.scoreType === 'tyt';
const isAyt = (e) => /^ayt-(say|ea|soz)$/.test(e.sablon || '') || /^ayt-/.test(e.scoreType || '');

async function fill() {
  const exams = (await DB.all('sinav')).sort((a, b) => String(b.tarih || '').localeCompare(String(a.tarih || '')) || b.id - a.id);
  const t = exams.filter(isTyt), a = exams.filter(isAyt), box = $('yks-box');
  box.hidden = !t.length || !a.length; if (box.hidden) return;
  const sel = $('yks-tyt'), keep = sel.value; sel.textContent = '';
  for (const e of t) sel.append(new Option(`${e.ad}${e.tarih ? ' · ' + new Date(e.tarih).toLocaleDateString('tr-TR') : ''}`, String(e.id)));
  if ([...sel.options].some((o) => o.value === keep)) sel.value = keep;
  const list = $('yks-ayt'), chk = new Set([...list.querySelectorAll('input:checked')].map((x) => x.value)), first = !list.children.length; list.textContent = '';
  const tDate = (t.find((e) => String(e.id) === sel.value) || {}).tarih || '';
  for (const e of a) {
    const lb = document.createElement('label'), cb = document.createElement('input'); lb.className = 'kp-check';
    cb.type = 'checkbox'; cb.value = String(e.id); cb.checked = chk.has(cb.value) || (first && tDate && e.tarih === tDate);
    lb.append(cb, document.createTextNode(` ${e.ad}${e.tarih ? ' · ' + new Date(e.tarih).toLocaleDateString('tr-TR') : ''}`)); list.append(lb);
  }
}

async function run() {
  const tid = +$('yks-tyt').value, aids = [...$('yks-ayt').querySelectorAll('input:checked')].map((x) => +x.value);
  if (!tid || !aids.length) { $('yks-info').textContent = 'Bir TYT ve en az bir AYT denemesi seçin.'; return; }
  if (!P) P = await fetch(new URL('../../ayt-puan-hesapla/parametreler.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error('Puan parametreleri okunamadı.'); return r.json(); });
  const rowsOf = async (id) => { const ex = await DB.get('sinav', id); return (await DB.byExam(id)).map((r) => ({ ...r, ev: evaluate(ex, r, null) })); };
  const [students, tRows, ...aRows] = await Promise.all([DB.all('ogrenci'), rowsOf(tid), ...aids.map(rowsOf)]);
  const byNo = new Map(students.map((s) => [String(s.no), s]));
  // AYT derslerinin kodu yoksa (serbest şablon) netler birleşemez: uyar
  const noCode = aRows.every((rows) => rows.every((r) => !r.ev.ok || !r.ev.secs.some((s) => AYT.includes(s.code))));
  const res = combineSessions(tRows, aRows, P).map((x) => ({ ...x, ad: (byNo.get(x.no) || {}).ad || '', sinif: (byNo.get(x.no) || {}).sinif || '' }));
  const f = $('yks-alan').value, sinif = $('rs-sinif').value;
  last = res.filter((x) => !sinif || x.sinif === sinif).sort((a, b) => (a[f + 'Sira'] ?? 1e9) - (b[f + 'Sira'] ?? 1e9) || coll.compare(a.ad || a.no, b.ad || b.no));
  const tb = $('yks-rows'); tb.textContent = '';
  for (const x of last) {
    const tr = document.createElement('tr');
    [x[f + 'Sira'] ?? '–', x.no, x.ad || 'kayıtsız', x.sinif, f2(x.tyt), f2(x.say), f2(x.ea), f2(x.soz), !x.girdi.tyt ? 'TYT\'ye girmedi' : !x.girdi.ayt ? 'AYT\'ye girmedi' : ''].forEach((t, i) => { const td = document.createElement('td'); td.textContent = t; if ([0, 1, 4, 5, 6, 7].includes(i)) td.className = 'n'; if (i === 8 && t) td.className = 'kp-flag'; tr.append(td); });
    tb.append(tr);
  }
  const both = res.filter((x) => x.girdi.tyt && x.girdi.ayt).length;
  $('yks-info').textContent = `${res.length} öğrenci; ${both} öğrenci iki oturuma da girdi. ${FIELDS[f]} puanına göre sıralı.${noCode ? ' Seçilen AYT denemelerinde ders kodu bulunamadı; AYT şablonlarıyla oluşturulmuş sınav seçin.' : ''} Puanlar yaklaşıktır; OBP eklenmemiştir.`;
  $('yks-xlsx').hidden = !last.length;
}

async function xlsx() {
  if (!last) return;
  await loadScript(`${VENDOR}xlsx@0.20.3/xlsx.full.min.js`);
  const X = window.XLSX, wb = X.utils.book_new(), r2 = (v) => (v == null ? '' : Math.round(v * 100) / 100);
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['No', 'Ad Soyad', 'Şube', 'TYT', 'TYT sıra', 'SAY', 'SAY sıra', 'EA', 'EA sıra', 'SÖZ', 'SÖZ sıra'], ...last.map((x) => [x.no, x.ad, x.sinif, r2(x.tyt), x.tytSira || '', r2(x.say), x.saySira || '', r2(x.ea), x.eaSira || '', r2(x.soz), x.sozSira || ''])]), 'YKS birleşik');
  downloadBlob(new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'yks-birlesik-sonuc.xlsx');
}

$('yks-run').addEventListener('click', () => run().catch(fail));
$('yks-alan').addEventListener('change', () => { if (last) run().catch(fail); });
$('yks-xlsx').addEventListener('click', () => xlsx().catch(fail));
$('tab-sonuc').addEventListener('click', () => setTimeout(() => fill().catch(fail), 0));
window.addEventListener('kp-reload', () => setTimeout(() => fill().catch(fail), 50));
