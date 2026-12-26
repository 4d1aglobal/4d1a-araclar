// Sonuçlar sekmesi → Yazılı puanlar: açık uçlu sorulara öğretmen puanı girilir, test bölümüyle toplam hesaplanır.
// Puanlar sınav kaydında, bu bilgisayarda saklanır.
import { showError, friendlyError, loadScript, downloadBlob } from '../../assets/js/ba.js';
import * as DB from './db.js';
import { sheetOf } from './excel.js';
import { evaluate } from './analiz.js';
import { combined, cellPoint, pointsFromRows, testMaxOf } from './yazili.js';

const $ = (id) => document.getElementById(id);
const VENDOR = new URL('../../vendor/', import.meta.url).href;
const coll = new Intl.Collator('tr', { numeric: true });
const fail = (err) => { console.error(err); showError($('kp-error'), err && err.message && /[çğıöşüÇĞİÖŞÜ]/.test(err.message) ? err.message : friendlyError(err)); };
const TR = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
const fileSafe = (s) => String(s).toLocaleLowerCase('tr-TR').replace(/[çğıöşüâîû]/g, (c) => TR[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sinav';
const f2 = (v) => (v == null ? '–' : Number(v).toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }));
const say = (t) => { $('yz-info').textContent = t; };
let cur = null; // { ex, list:[{ no, ad, sinif, ev }] }
// Yazılmış ama henüz kaydedilmemiş hücreler ("sınav|no|soru" → { text }). Tablo o sırada yeniden çizilirse yazılan silinmez.
const drafts = new Map();
const draftKey = (exId, no, ci) => `${exId}|${no}|${ci}`;
// Kayıtlar ve tablo okumaları sıraya girer: iki kayıt birbirinin puanını silmesin, tablo kaydın öncesindeki puanlarla çizilmesin.
let queue = Promise.resolve(), loadNo = 0;
const inTurn = (fn) => { const p = queue.then(fn); queue = p.catch(() => {}); return p; };

const load = () => { const my = ++loadNo; return inTurn(() => (my === loadNo ? read(my) : null)); };
async function read(my) {
  const id = $('rs-exam').value, box = $('yz-box');
  const ex = id ? await DB.get('sinav', +id) : null;
  if (my !== loadNo) return;
  if (!ex || !(ex.yazili || []).length) { box.hidden = true; cur = null; return; }
  box.hidden = false;
  const students = await DB.all('ogrenci'), byNo = new Map(students.map((s) => [String(s.no), s])), sinif = $('rs-sinif').value;
  const res = await DB.byExam(ex.id), seen = new Set(), list = [];
  for (const r of res) { const st = byNo.get(String(r.no)) || {}; seen.add(String(r.no)); list.push({ no: String(r.no), ad: st.ad || '', sinif: st.sinif || '', ev: evaluate(ex, r, null) }); }
  // kâğıdı okunmamış ama puanı girilmiş öğrenciler (yalnız yazılıya girenler)
  for (const no in ex.yaziliPuan || {}) if (!seen.has(no)) { const st = byNo.get(no) || {}; list.push({ no, ad: st.ad || '', sinif: st.sinif || '', ev: null }); seen.add(no); }
  if (my !== loadNo) return; // bu arada daha yeni bir yenileme istendi
  cur = { ex, list: list.filter((x) => !sinif || x.sinif === sinif).sort((a, b) => coll.compare(a.sinif, b.sinif) || coll.compare(a.ad || a.no, b.ad || b.no)) };
  render();
}

function render() {
  const { ex, list } = cur, q = ex.yazili, head = $('yz-head'), tb = $('yz-rows');
  const act = tb.contains(document.activeElement) && document.activeElement.dataset.c != null ? document.activeElement : null;
  const focus = act && { key: act.dataset.k, from: act.selectionStart, to: act.selectionEnd };
  head.textContent = ''; tb.textContent = '';
  for (const t of ['Öğrenci', ...q.map((x) => `${x.ad} (${f2(x.max)})`), `Test (${f2(testMaxOf(ex))})`, 'Toplam']) { const th = document.createElement('th'); th.textContent = t; if (t !== 'Öğrenci') th.className = 'n'; head.append(th); }
  list.forEach((x, ri) => {
    const tr = document.createElement('tr'), name = document.createElement('td'); name.textContent = `${x.ad || 'kayıtsız'} (${x.no})${x.sinif ? ' · ' + x.sinif : ''}`; tr.append(name);
    const pts = ((ex.yaziliPuan || {})[x.no]) || [];
    q.forEach((qq, ci) => {
      const td = document.createElement('td'), inp = document.createElement('input');
      td.className = 'n'; inp.type = 'text'; inp.inputMode = 'decimal'; inp.className = 'kp-num'; inp.value = pts[ci] == null ? '' : String(pts[ci]).replace('.', ',');
      const key = draftKey(ex.id, x.no, ci), d = drafts.get(key);
      if (d) { inp.value = d.text; if (cellPoint(d.text, qq.max).err) inp.setAttribute('aria-invalid', 'true'); }
      inp.dataset.r = ri; inp.dataset.c = ci; inp.dataset.k = key; inp.setAttribute('aria-label', `${x.ad || x.no}, ${qq.ad} puanı (en çok ${f2(qq.max)})`);
      const commit = () => save(ex, x.no, ci, inp).catch(fail);
      inp.addEventListener('input', () => drafts.set(key, { text: inp.value }));
      // yeniden çizilen hücrede tarayıcı "change" göndermez; bu yüzden hücreden çıkış da kaydeder
      // otomatik doldurma gibi yollar "input" göndermeden yalnız "change" gönderebilir
      inp.addEventListener('change', () => { if (!drafts.has(key)) drafts.set(key, { text: inp.value }); commit(); });
      inp.addEventListener('blur', commit);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const nx = tb.querySelector(`input[data-r="${ri + 1}"][data-c="${ci}"]`) || tb.querySelector(`input[data-r="0"][data-c="${ci + 1}"]`); commit(); if (nx) nx.focus(); } });
      td.append(inp); tr.append(td);
    });
    const t = document.createElement('td'), s = document.createElement('td'); t.className = s.className = 'n'; tr.append(t, s);
    fillTotals(x, tr); tb.append(tr);
  });
  const back = focus && [...tb.querySelectorAll('input')].find((i) => i.dataset.k === focus.key);
  if (back) { back.focus(); back.setSelectionRange(focus.from, focus.to); }
  progress();
}
function progress() {
  const { ex, list } = cur, q = ex.yazili;
  const done = list.filter((x) => { const p = (ex.yaziliPuan || {})[x.no] || []; return q.every((_, i) => p[i] != null); }).length;
  say(list.length ? `${done} / ${list.length} öğrencinin bütün yazılı puanları girildi. Hücreye puanı yazıp Enter'a basın; alttaki öğrenciye geçer.` : 'Bu şubede sonuç yok.');
}

function fillTotals(x, tr) {
  const p = ((cur.ex.yaziliPuan || {})[x.no]) || [], c = combined(cur.ex, x.ev, p), tds = tr.querySelectorAll('td');
  tds[tds.length - 2].textContent = x.ev && x.ev.ok ? f2(c.test) : 'kâğıt yok';
  tds[tds.length - 1].textContent = c.eksik ? `${f2(c.toplam)} (eksik ${c.eksik})` : f2(c.toplam);
}

async function save(ex, no, ci, inp) {
  const key = draftKey(ex.id, no, ci), d = drafts.get(key), q = ex.yazili[ci];
  if (!d || d.saving) return;
  const c = cellPoint(d.text, q.max);
  if (c.err) { inp.setAttribute('aria-invalid', 'true'); say(`${q.ad}: ${c.err}. Değer kaydedilmedi.`); return; }
  inp.removeAttribute('aria-invalid'); d.saving = true;
  let fresh;
  try {
    // sırada beklerken başka sınav açılabilir: puan, yazıldığı sınava kaydedilir
    fresh = await inTurn(async () => {
      const x = await DB.get('sinav', ex.id); if (!x) throw new Error('Sınav bulunamadı; silinmiş olabilir. Puan kaydedilmedi.');
      const yp = { ...(x.yaziliPuan || {}) }, arr = (yp[no] || []).slice();
      while (arr.length < ex.yazili.length) arr.push(null);
      arr[ci] = c.v; yp[no] = arr; x.yaziliPuan = yp;
      await DB.put('sinav', x);
      if (cur && cur.ex.id === x.id) cur.ex = x;
      return x;
    });
  } catch (e) { d.saving = false; throw e; }
  if (drafts.get(key) === d) drafts.delete(key); // kaydedilirken yeniden yazıldıysa yeni değer bekler
  window.dispatchEvent(new CustomEvent('kp-exam-saved', { detail: fresh }));
  if (!cur || cur.ex.id !== ex.id) return;
  const i = cur.list.findIndex((x) => x.no === no), tr = $('yz-rows').children[i];
  if (tr) fillTotals(cur.list[i], tr);
  progress();
}

async function template() {
  if (!cur) return;
  await loadScript(`${VENDOR}xlsx@0.20.3/xlsx.full.min.js`);
  const X = window.XLSX, wb = X.utils.book_new(), yp = cur.ex.yaziliPuan || {};
  const aoa = [['No', 'Ad Soyad', 'Şube', ...cur.ex.yazili.map((q) => q.ad)], ...cur.list.map((x) => [x.no, x.ad, x.sinif, ...cur.ex.yazili.map((_, i) => { const v = (yp[x.no] || [])[i]; return v == null ? '' : v; })])];
  X.utils.book_append_sheet(wb, sheetOf(X, aoa), 'Yazılı puanlar');
  downloadBlob(new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `yazili-puanlar-${fileSafe(cur.ex.ad)}.xlsx`);
}

async function importFile(file) {
  if (!cur) return;
  await loadScript(`${VENDOR}xlsx@0.20.3/xlsx.full.min.js`);
  const X = window.XLSX, wb = X.read(await file.arrayBuffer(), { type: 'array' }), rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' });
  const r = pointsFromRows(rows, cur.ex);
  if (!r.count) { showError($('kp-error'), r.errors.join(' ') || 'Dosyada puan bulunamadı.'); return; }
  const exId = cur.ex.id;
  const fresh = await inTurn(async () => {
    const x = await DB.get('sinav', exId); if (!x) throw new Error('Sınav bulunamadı; silinmiş olabilir. Puanlar alınmadı.');
    const yp = { ...(x.yaziliPuan || {}) };
    // dosyada boş bırakılan hücre mevcut puanı silmez
    for (const no in r.puan) { const old = yp[no] || []; yp[no] = r.puan[no].map((v, i) => (v == null ? old[i] ?? null : v)); }
    x.yaziliPuan = yp; await DB.put('sinav', x); return x;
  });
  window.dispatchEvent(new CustomEvent('kp-exam-saved', { detail: fresh }));
  await load();
  say(`${r.count} öğrencinin puanı dosyadan alındı.${r.errors.length ? ' ' + r.errors.slice(0, 3).join(' ') : ''}`);
}

$('yz-xlsx').addEventListener('click', () => template().catch(fail));
$('yz-file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importFile(f).catch(fail); });
for (const id of ['rs-exam', 'rs-sinif']) $(id).addEventListener('change', () => load().catch(fail));
$('tab-sonuc').addEventListener('click', () => setTimeout(() => load().catch(fail), 0));
window.addEventListener('kp-reload', () => setTimeout(() => load().catch(fail), 50));
