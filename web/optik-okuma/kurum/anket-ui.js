// Analiz sekmesi → Anket sonuçları; anket soru kâğıdı ve sonuç raporu (PDF), Excel. Hepsi bu bilgisayarda.
import { showError, friendlyError, loadScript, downloadBlob } from '../../assets/js/ba.js';
import * as DB from './db.js';
import { sheetOf } from './excel.js';
import { LET } from '../logic.js';
import { SCALES, surveyStats, overall } from './anket.js';
import { pdfWriter } from './pdfyaz.js';

const $ = (id) => document.getElementById(id);
const VENDOR = new URL('../../vendor/', import.meta.url).href;
const fail = (err) => { console.error(err); showError($('kp-error'), friendlyError(err)); };
const TR = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
const fileSafe = (s) => String(s).toLocaleLowerCase('tr-TR').replace(/[çğıöşüâîû]/g, (c) => TR[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'anket';
const pc = (v) => (v == null ? '–' : `%${Math.round(v * 100)}`);
const f2 = (v) => (v == null ? '–' : Number(v).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
let cur = null;

const labels = (ex) => (SCALES[ex.olcek] || SCALES.katilim).slice(0, ex.choices || 5);

async function render() {
  const id = $('an-exam').value, box = $('an-anket');
  const ex = id ? await DB.get('sinav', +id) : null;
  $('p-analiz').classList.toggle('kp-anket', !!(ex && ex.anket)); // ankette net, soru ve kazanım analizi yoktur
  if (!ex || !ex.anket) { box.hidden = true; cur = null; return; }
  box.hidden = false;
  const st = surveyStats(ex, await DB.byExam(ex.id)), L = labels(ex), k = L.length;
  cur = { ex, st };
  const head = $('an-anket-head'), tb = $('an-anket-rows'); head.textContent = ''; tb.textContent = '';
  for (const t of ['Soru', ...L.map((l, j) => `${LET[j]}: ${l}`), 'Boş', `Ortalama (${k} üzerinden)`, 'Olumlu']) { const th = document.createElement('th'); th.textContent = t; if (t !== 'Soru') th.className = 'n'; head.append(th); }
  for (const s of st.sorular) {
    const tr = document.createElement('tr');
    [`${s.no}. ${s.metin}`, ...s.say.map((c) => (s.yanit ? `${c} (${pc(c / s.yanit)})` : '0')), s.bos + s.gecersiz, f2(s.ort), pc(s.olumlu)].forEach((t, i) => { const td = document.createElement('td'); td.textContent = t; td.className = i ? 'n' : 'kp-wrap'; if (i === k + 2 && s.ort != null && s.ort < (k + 1) / 2) td.classList.add('kp-low'); tr.append(td); });
    tb.append(tr);
  }
  $('an-anket-info').textContent = st.n ? `${st.n} form okundu. Genel ortalama ${f2(overall(st))} / ${k}. Formlar anonimdir; öğrenci numarası okunmaz.` : 'Henüz okunan form yok. Okuma sekmesinde bu anketi seçip formları okutun.';
}

async function questionSheet() {
  if (!cur) return;
  const { ex } = cur, L = labels(ex), kurum = (await DB.get('ayar', 'kurum')) || {};
  const w = await pdfWriter(`${ex.ad} anket soruları`); w.foot = 'Cevaplarınızı optik forma işaretleyin. Numara ve ad alanını boş bırakın; anket anonimdir.';
  w.head = null; w.page();
  w.text(kurum.ad || '', w.M, w.y - 10, { size: 8, color: w.C.mute }); w.y -= 30;
  w.text(ex.ad, w.M, w.y, { size: 15, min: 10, bold: true, color: w.C.acc }); w.y -= 16;
  w.note(`Her soru için optik formdaki aynı numaralı satıra bir şık işaretleyin: ${L.map((l, j) => `${LET[j]} ${l}`).join(' · ')}`, 8.5); w.rule(w.y, w.C.acc, 1); w.y -= 6;
  w.table([{ t: 'No', w: 0.8, align: 'right' }, { t: 'Soru', w: 9, wrap: 8 }, ...L.map((_, j) => ({ t: LET[j], w: 0.6 }))], (ex.anketSorular || []).map((q, i) => [i + 1, q, ...L.map(() => '○')]), { rh: 20, size: 9.5 });
  w.footer(); w.footer = () => {};
  downloadBlob(await w.save(), `anket-sorulari-${fileSafe(ex.ad)}.pdf`);
}

async function reportPdf() {
  if (!cur || !cur.st.n) return;
  const { ex, st } = cur, L = labels(ex), kurum = (await DB.get('ayar', 'kurum')) || {};
  const w = await pdfWriter(`${ex.ad} anket sonuçları`); w.foot = 'Anket anonimdir; formlar 4D1A Optik Okuma ile bu bilgisayarda okundu.';
  w.head = () => { w.text(kurum.ad || '', w.M, w.y - 10, { size: 8, color: w.C.mute }); w.y -= 18; };
  w.page(); w.y -= 12;
  w.text(`${ex.ad}: anket sonuçları`, w.M, w.y, { size: 15, min: 10, bold: true, color: w.C.acc }); w.y -= 14;
  w.text(`${st.n} form · genel ortalama ${f2(overall(st))} / ${L.length}${ex.tarih ? ' · ' + new Date(ex.tarih).toLocaleDateString('tr-TR') : ''}`, w.M, w.y, { size: 9, color: w.C.mute }); w.y -= 8; w.rule(w.y, w.C.acc, 1);
  w.h('Sorular (en düşük ortalama işaretli)', 10.5);
  w.table([{ t: 'Soru', w: 7, wrap: 4 }, ...L.map((_, j) => ({ t: LET[j], w: 1, align: 'right' })), { t: 'Ort.', w: 1.1, align: 'right' }, { t: 'Olumlu', w: 1.3, align: 'right' }],
    st.sorular.map((s) => [`${s.no}. ${s.metin}`, ...s.say.map((c) => (s.yanit ? pc(c / s.yanit) : '–')), f2(s.ort), pc(s.olumlu)]),
    { size: 8.5, color: (ri, ci) => { const s = st.sorular[ri]; return ci === L.length + 1 && s.ort != null && s.ort < (L.length + 1) / 2 ? w.C.red : w.C.ink; } });
  w.y -= 6; w.note(`Şıklar: ${L.map((l, j) => `${LET[j]} ${l}`).join(' · ')}. Ortalama: ${LET[0]} = ${L.length} puan … ${LET[L.length - 1]} = 1 puan; boş ve çift işaret ortalamaya girmez.`);
  w.footer(); w.footer = () => {};
  downloadBlob(await w.save(), `anket-sonuclari-${fileSafe(ex.ad)}.pdf`);
}

async function xlsx() {
  if (!cur) return;
  await loadScript(`${VENDOR}xlsx@0.20.3/xlsx.full.min.js`);
  const { ex, st } = cur, L = labels(ex), X = window.XLSX, wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, sheetOf(X, [['No', 'Soru', ...L, 'Boş', 'Geçersiz', 'Yanıt', 'Ortalama', 'Olumlu oranı'], ...st.sorular.map((s) => [s.no, s.metin, ...s.say, s.bos, s.gecersiz, s.yanit, s.ort == null ? '' : Math.round(s.ort * 100) / 100, s.olumlu == null ? '' : Math.round(s.olumlu * 1000) / 1000])]), 'Anket');
  downloadBlob(new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `anket-sonuclari-${fileSafe(ex.ad)}.xlsx`);
}

const run = (fn) => () => fn().catch(fail);
$('an-anket-sheet').addEventListener('click', run(questionSheet));
$('an-anket-pdf').addEventListener('click', run(reportPdf));
$('an-anket-xlsx').addEventListener('click', run(xlsx));
$('an-exam').addEventListener('change', run(render));
$('tab-analiz').addEventListener('click', () => setTimeout(run(render), 0));
window.addEventListener('kp-reload', () => setTimeout(run(render), 50));
