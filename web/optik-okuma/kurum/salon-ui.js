// Kurum paneli → "Salon ve dağıtım" sekmesi: salon yerleşimi, kitapçık atama, salon listeleri,
// salon sırasıyla kişiye özel formlar ve okumadan sonra girmeyen/kitapçığı farklı denetimi. Veri bu bilgisayarda kalır.
import { downloadBlob, showError, friendlyError, loadScript } from '../../assets/js/ba.js';
import * as O from '../logic.js';
import { inClass } from './analiz.js';
import { studentFormsPdf } from '../form.js';
import * as DB from './db.js';
import { sheetOf } from './excel.js';
import { parseHalls, place, hallSummary, distributionCheck } from './salon.js';
import { reconcile } from './takip.js';

const $ = (id) => document.getElementById(id);
const VENDOR = new URL('../../vendor/', import.meta.url).href;
const coll = new Intl.Collator('tr', { numeric: true });
const fail = (err) => { console.error(err); showError($('kp-error'), err && err.message && /[çğıöşüÇĞİÖŞÜ]/.test(err.message) ? err.message : friendlyError(err)); };
const status = (m) => { $('kp-status').textContent = m || ''; };
const TR = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
const fileSafe = (s) => String(s).toLocaleLowerCase('tr-TR').replace(/[çğıöşüâîû]/g, (c) => TR[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sinav';
const booksOf = (ex) => (ex && ex.booklet ? (ex.books === 4 ? 'ABCD' : 'AB') : '');

let exams = [], students = [];
const exam = () => exams.find((e) => String(e.id) === $('sl-exam').value);

let yukTur = 0, cizTur = 0; // eşzamanlı iki yüklemeden ya da çizimden yalnızca sonuncusu yazar
async function load() {
  const tur = ++yukTur, son = await Promise.all([DB.all('sinav'), DB.all('ogrenci')]); if (tur !== yukTur) return;
  [exams, students] = son;
  exams.sort((a, b) => String(b.tarih || '').localeCompare(String(a.tarih || '')) || b.id - a.id);
  const sel = $('sl-exam'), keep = sel.value; sel.textContent = '';
  if (!exams.length) sel.append(new Option('Önce "Sınavlar" sekmesinde sınav oluşturun', ''));
  for (const e of exams) sel.append(new Option(`${e.ad}${e.tarih ? ' · ' + new Date(e.tarih).toLocaleDateString('tr-TR') : ''}`, String(e.id)));
  if (keep && exams.some((e) => String(e.id) === keep)) sel.value = keep;
  const ss = $('sl-sinif'), k2 = ss.value; ss.length = 1;
  for (const c of [...new Set(students.map((s) => s.sinif).filter(Boolean))].sort(coll.compare)) ss.append(new Option(c, c));
  ss.value = k2 && [...ss.options].some((o) => o.value === k2) ? k2 : '';
  await examChanged(false);
}

async function examChanged(resetForm = true) {
  const ex = exam(), plan = ex && ex.salon;
  if (resetForm || plan) {
    $('sl-halls').value = plan ? plan.salonlar.map((h) => `${h.ad}: ${h.kap}`).join('\n') : $('sl-halls').value;
    if (plan) { $('sl-mode').value = plan.duzen || 'karisik'; $('sl-sinif').value = plan.sinif || ''; }
  }
  hallsInfo();
  await render();
}

const chosen = () => inClass(students, $('sl-sinif').value);
function hallsInfo() {
  const { halls, errors } = parseHalls($('sl-halls').value), cap = halls.reduce((t, h) => t + h.kap, 0), n = chosen().length;
  $('sl-halls-info').textContent = [halls.length ? `${halls.length} salon, ${cap} kişilik; yerleştirilecek öğrenci: ${n}.` : '', cap && cap < n ? `Kapasite ${n - cap} kişi eksik.` : '', ...errors].filter(Boolean).join(' ');
}

async function render() {
  const tur = ++cizTur, ex = exam(), tb = $('sl-rows'); tb.textContent = ''; $('sl-info').textContent = '';
  const plan = ex && ex.salon;
  $('sl-xlsx').disabled = $('sl-forms').disabled = !plan;
  $('sl-tablewrap').hidden = $('sl-seats').hidden = !plan; $('sl-place').textContent = plan ? 'Yeniden yerleştir' : 'Yerleştir ve kaydet';
  if (!plan) { $('sl-info').textContent = !ex ? '' : !students.length ? 'Önce Öğrenciler sekmesinden öğrenci listesini alın.' : 'Bu sınav için henüz yerleşim yok. Salonları yazıp yerleştirin; listeler ve salon sıralı formlar o zaman açılır.'; return; }
  renderSeats(ex);
  const sum = hallSummary(plan), rows = await DB.byExam(ex.id), byNo = new Map(students.map((s) => [String(s.no), s])); if (tur !== cizTur) return;
  const chk = rows.length ? distributionCheck(plan, rows, byNo) : null;
  const teslim = plan.teslim || [], rec = reconcile(plan.salonlar, teslim, chk ? chk.salonlar.map((x) => x.okunan) : []);
  sum.forEach((h, i) => {
    const c = chk && chk.salonlar[i], tr = document.createElement('tr'), r = rec[i];
    const cells = [h.ad, h.kap, h.n, Object.entries(h.kitap).sort(([a], [b]) => a.localeCompare(b)).map(([L, n]) => `${L}: ${n}`).join(', ') || '–', null,
      c ? `${c.okunan} / ${c.beklenen}` : '–',
      c ? (c.eksik.length ? c.eksik.map((x) => `${x.sira}. ${x.ad || x.no}`).join(', ') : 'yok') : '–',
      c ? (c.farkli.length ? c.farkli.map((x) => `${x.sira}. ${x.ad || x.no} (${x.atanan} yerine ${x.kagit})`).join(', ') : 'yok') : '–'];
    cells.forEach((t, k) => {
      const td = document.createElement('td');
      if (k === 4) {
        // salon görevlisinin teslim ettiği kâğıt sayısı: okunanla tutmazsa kayıp ya da okunmamış kâğıt var
        const inp = document.createElement('input'); inp.type = 'number'; inp.min = '0'; inp.max = '999'; inp.inputMode = 'numeric'; inp.className = 'kp-num';
        inp.value = teslim[i] ?? ''; inp.setAttribute('aria-label', `${h.ad}: teslim edilen kâğıt sayısı`);
        inp.addEventListener('change', () => saveTeslim(i, inp.value).catch(fail));
        td.append(inp);
        if (r.fark) { const sp = document.createElement('span'); sp.className = 'kp-flag'; sp.textContent = r.fark > 0 ? ` ${r.fark} kâğıt okunmadı` : ` ${-r.fark} fazla okundu`; td.append(sp); }
        td.className = 'n'; tr.append(td); return;
      }
      td.textContent = String(t); if (k >= 1 && k <= 2 || k === 5) td.className = 'n'; if ((k === 6 || k === 7) && t !== 'yok' && t !== '–') td.classList.add('kp-flag'); tr.append(td);
    });
    tb.append(tr);
  });
  const notes = [`Yerleşim ${new Date(plan.tarih).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })} tarihinde kaydedildi.`];
  if (plan.kalan && plan.kalan.length) notes.push(`${plan.kalan.length} öğrenci kapasite yetmediği için yerleşmedi.`);
  const bad = rec.filter((x) => x.fark);
  if (bad.length) notes.push(`Kâğıt sayısı tutmayan salon: ${bad.map((x) => `${x.ad} (teslim ${x.teslim}, okunan ${x.okunan})`).join(', ')}. Okunmamış ya da kaybolmuş kâğıt olabilir; karneden önce kontrol edin.`);
  else if (rec.some((x) => x.teslim != null)) notes.push('Teslim edilen kâğıt sayıları okunanlarla tutuyor.');
  if (chk) {
    const miss = chk.salonlar.reduce((t, x) => t + x.eksik.length, 0), diff = chk.salonlar.reduce((t, x) => t + x.farkli.length, 0);
    notes.push(`${rows.length} kâğıt okundu: ${miss} öğrenci girmedi${diff ? `, ${diff} kâğıtta kitapçık atanandan farklı (kâğıt, işaretlenen kitapçığın anahtarıyla puanlanır; dağıtımı kontrol edin)` : ''}.`);
    if (chk.planDisi.length) notes.push(`Yerleşimde olmayan ${chk.planDisi.length} öğrencinin kâğıdı var: ${chk.planDisi.slice(0, 8).map((x) => x.ad || x.no).join(', ')}${chk.planDisi.length > 8 ? '…' : ''}.`);
  } else notes.push('Kâğıtlar okununca her salonda girmeyenler ve kitapçığı farklı kâğıtlar burada görünür.');
  $('sl-info').textContent = notes.join(' ');
}

async function doPlace() {
  showError($('kp-error'), null);
  const ex = exam(); if (!ex) throw new Error('Önce bir sınav seçin.');
  const { halls, errors } = parseHalls($('sl-halls').value);
  if (errors.length) throw new Error(errors[0]);
  if (!halls.length) throw new Error('En az bir salon yazın, örneğin "Salon 1: 30".');
  const list = chosen(); if (!list.length) throw new Error('Yerleştirilecek öğrenci yok. Önce Öğrenciler sekmesinden liste ekleyin.');
  if (ex.salon && !window.confirm('Bu sınavın kayıtlı yerleşimi değişecek: herkesin salonu, sırası ve kitapçığı yeniden dağıtılır. Salon sıralı formları bastıysanız eski formlar geçersiz olur. Devam edilsin mi?')) return;
  const books = booksOf(ex), r = place(list, halls, { mode: $('sl-mode').value, books, seed: `${ex.id}|${Date.now()}` });
  const fresh = { ...(await DB.get('sinav', ex.id)), salon: { salonlar: halls, atama: r.atama, kalan: r.kalan, duzen: $('sl-mode').value, sinif: $('sl-sinif').value, tarih: new Date().toISOString() } };
  await DB.put('sinav', fresh);
  window.dispatchEvent(new CustomEvent('kp-reload'));
  await load();
  status(`${Object.keys(r.atama).length} öğrenci ${halls.length} salona yerleştirildi${books ? `; kitapçıklar sıra numarasına göre dönüşümlü (${books.split('').join(', ')})` : ''}.${r.kalan.length ? ` ${r.kalan.length} öğrenci yerleşmedi: salon ekleyin.` : ''}`);
}

async function saveTeslim(i, v) {
  const ex = exam(); if (!ex || !ex.salon) return;
  const fresh = await DB.get('sinav', ex.id), t = (fresh.salon.teslim || []).slice();
  t[i] = v === '' ? null : Math.max(0, parseInt(v, 10) || 0);
  fresh.salon = { ...fresh.salon, teslim: t };
  await DB.put('sinav', fresh);
  window.dispatchEvent(new CustomEvent('kp-reload'));
  await load(); // sürmekte olan eski yükleme bu kaydı ezmesin
}

/** Yerleşimin ekrandaki listesi: Excel indirmeden kimin nerede oturduğu görülür. */
function renderSeats(ex) {
  const box = $('sl-seats-body'), all = seated(ex), kit = !!booksOf(ex); box.textContent = '';
  ex.salon.salonlar.forEach((h, hi) => {
    const t = document.createElement('h4'), ol = document.createElement('ol'), rows = all.filter((x) => x.h === hi); if (!rows.length) return;
    t.className = 'kp-h3'; t.textContent = `${h.ad} (${rows.length} öğrenci)`; ol.className = 'kp-cols';
    for (const x of rows) { const li = document.createElement('li'); li.value = x.sira; li.textContent = `${x.st.ad || x.st.no}${x.st.sinif ? ` · ${x.st.sinif}` : ''}${kit && x.L ? ` · ${x.L}` : ''}`; ol.append(li); }
    box.append(t, ol);
  });
}

/** Yerleşimdeki öğrenciler salon ve sıra sırasıyla. */
function seated(ex) {
  const byNo = new Map(students.map((s) => [String(s.no), s])), out = [];
  for (const no in ex.salon.atama) { const [h, sira, L] = ex.salon.atama[no], st = byNo.get(String(no)) || { no, ad: '', sinif: '' }; out.push({ st, h, sira, L, salon: ex.salon.salonlar[h].ad }); }
  return out.sort((a, b) => a.h - b.h || a.sira - b.sira);
}

async function xlsx() {
  const ex = exam(); if (!ex || !ex.salon) return;
  await loadScript(`${VENDOR}xlsx@0.20.3/xlsx.full.min.js`);
  const X = window.XLSX, wb = X.utils.book_new(), safe = (t) => String(t).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Salon';
  const all = seated(ex), kit = !!booksOf(ex), used = new Set();
  // kapı listesi: ada göre, öğrenci salonunu ve sırasını bulsun
  const door = [['Ad soyad', 'No', 'Şube', 'Salon', 'Sıra', ...(kit ? ['Kitapçık'] : [])], ...all.slice().sort((a, b) => coll.compare(a.st.ad || '', b.st.ad || '')).map((x) => [x.st.ad, x.st.no, x.st.sinif || '', x.salon, x.sira, ...(kit ? [x.L] : [])])];
  X.utils.book_append_sheet(wb, sheetOf(X, door), 'Kapı listesi'); used.add('kapı listesi');
  ex.salon.salonlar.forEach((h, hi) => {
    const rows = all.filter((x) => x.h === hi);
    const aoa = [[`${ex.ad} · ${h.ad}`], [], ['Sıra', 'No', 'Ad soyad', 'Şube', ...(kit ? ['Kitapçık'] : []), 'İmza'], ...rows.map((x) => [x.sira, x.st.no, x.st.ad, x.st.sinif || '', ...(kit ? [x.L] : []), ''])];
    let nm = safe(h.ad); while (used.has(nm.toLocaleLowerCase('tr-TR'))) nm = safe(`${nm.slice(0, 28)} ${hi + 1}`); used.add(nm.toLocaleLowerCase('tr-TR'));
    X.utils.book_append_sheet(wb, sheetOf(X, aoa, 2), nm);
  });
  downloadBlob(new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `salon-listeleri-${fileSafe(ex.ad)}.xlsx`);
  status(`Salon listeleri indirildi (${ex.salon.salonlar.length} salon + kapı listesi).`);
}

async function forms() {
  const ex = exam(); if (!ex || !ex.salon) return;
  const b = $('sl-forms'); b.disabled = true;
  try {
    const code = O.examCode(ex.ad, ex.tarih), list = seated(ex), opt = ex.booklet ? (ex.books === 4 ? 4 : true) : false;
    // karekodda atanan kitapçık da bulunur: öğrenci kitapçığı işaretlemeyi unutursa okuma bunu kullanır
    const pdf = await studentFormsPdf(ex.n, ex.choices, ex.ad, list.map((x) => ({ name: x.st.ad, no: x.st.no, cls: x.st.sinif, qr: O.qrText({ exam: code, no: x.st.no, booklet: x.L }), yer: `${x.salon}, sıra ${x.sira}${x.L ? `, kitapçık ${x.L}` : ''}.` })), { booklet: opt }, (i, n) => status(`Formlar hazırlanıyor: ${i} / ${n}`));
    downloadBlob(pdf, `salon-formlari-${fileSafe(ex.ad)}.pdf`);
    status(`${list.length} kişiye özel form salon ve sıra sırasıyla hazırlandı; her formun altında salon, sıra${ex.booklet ? ' ve kitapçık türü' : ''} yazar.`);
  } finally { b.disabled = false; }
}

$('sl-exam').addEventListener('change', () => examChanged().catch(fail));
$('sl-sinif').addEventListener('change', hallsInfo);
$('sl-halls').addEventListener('input', hallsInfo);
$('sl-place').addEventListener('click', () => doPlace().catch(fail));
$('sl-xlsx').addEventListener('click', () => xlsx().catch(fail));
$('sl-forms').addEventListener('click', () => forms().catch(fail));
$('tab-salon').addEventListener('click', () => load().catch(fail));
load().catch(() => {});
