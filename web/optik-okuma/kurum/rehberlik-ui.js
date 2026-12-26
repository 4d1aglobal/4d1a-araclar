// Analiz sekmesi → Rehberlik erken uyarı listesi. Bütün sınavların sonuçları bu bilgisayarda hesaplanır.
import { showError, friendlyError, loadScript, downloadBlob } from '../../assets/js/ba.js';
import * as DB from './db.js';
import { sheetOf } from './excel.js';
import { evaluate, inClass } from './analiz.js';
import { loadParams } from './sablon.js';
import { earlyWarnings } from './takip.js';

const $ = (id) => document.getElementById(id);
const VENDOR = new URL('../../vendor/', import.meta.url).href;
const coll = new Intl.Collator('tr', { numeric: true });
const fail = (err) => { console.error(err); showError($('kp-error'), friendlyError(err)); };
const fmt = (v) => (v == null ? '–' : Number(v).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const r2 = (v) => (v == null ? '' : Math.round(v * 100) / 100);
let last = [];

async function compute() {
  const [students, exams] = await Promise.all([DB.all('ogrenci'), DB.all('sinav')]);
  const byNo = new Map(students.map((s) => [s.no, s])), series = [];
  for (const ex of exams.slice().sort((a, b) => String(a.tarih || '').localeCompare(String(b.tarih || '')) || a.id - b.id)) {
    const P = ex.scoreType ? await loadParams(ex.scoreType).catch(() => null) : null;
    const rows = (await DB.byExam(ex.id)).map((r) => ({ ...r, sinif: (byNo.get(r.no) || {}).sinif || '', ev: evaluate(ex, r, P) }));
    series.push({ exam: ex, rows });
  }
  const sinif = $('an-warn-sinif').value;
  const ss = $('an-warn-sinif'), keep = ss.value; ss.length = 1;
  for (const c of [...new Set(students.map((s) => s.sinif).filter(Boolean))].sort(coll.compare)) ss.append(new Option(c, c));
  ss.value = [...ss.options].some((o) => o.value === keep) ? keep : '';
  return earlyWarnings(series, inClass(students, sinif), { oran: +$('an-warn-esik').value });
}

let tur = 0;
async function render() {
  const t = ++tur, list = await compute(); if (t !== tur) return; // eşzamanlı iki çizimden yalnızca sonuncusu yazar
  last = list;
  const tb = $('an-warn-rows'); tb.textContent = '';
  if (!last.length) { const tr = document.createElement('tr'), td = document.createElement('td'); td.colSpan = 5; td.className = 'kp-muted'; td.textContent = 'Uyarı gerektiren öğrenci yok (ya da henüz yeterli sınav sonucu yok).'; tr.append(td); tb.append(tr); return; }
  for (const w of last) {
    const tr = document.createElement('tr');
    [`${w.ad || w.no} (${w.no})`, w.sinif, fmt(w.son), fmt(w.onceki), w.uyarilar.join('; ')].forEach((t, i) => { const td = document.createElement('td'); td.textContent = t; if (i === 2 || i === 3) td.className = 'n'; if (i === 4) td.className = 'kp-wrap'; tr.append(td); });
    tb.append(tr);
  }
}

$('an-warn-xlsx').addEventListener('click', async () => {
  try {
    await loadScript(`${VENDOR}xlsx@0.20.3/xlsx.full.min.js`);
    const X = window.XLSX, wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, sheetOf(X, [['No', 'Ad soyad', 'Şube', 'Son net', 'Önceki net', 'Uyarılar'], ...last.map((w) => [w.no, w.ad, w.sinif, r2(w.son), r2(w.onceki), w.uyarilar.join('; ')])]), 'Rehberlik');
    downloadBlob(new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'rehberlik-erken-uyari.xlsx');
  } catch (e) { fail(e); }
});
for (const id of ['an-warn-esik', 'an-warn-sinif']) $(id).addEventListener('change', () => render().catch(fail));
$('tab-analiz').addEventListener('click', () => render().catch(fail));
