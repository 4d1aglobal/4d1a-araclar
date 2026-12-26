// Öğrenciler sekmesi → Yoklama ve etüt: sınıf listesi basılı yoklama formu, taranan formların okunması, devamsızlık özeti.
// Formlar bu bilgisayarda okunur; kayıtlar tarayıcının deposunda (ayar deposu, 'yoklama:' kimliğiyle) durur.
import { showError, friendlyError, loadScript, downloadBlob } from '../../assets/js/ba.js';
import * as DB from './db.js';
import { sheetOf } from './excel.js';
import * as O from '../logic.js';
import { makeCanvas, pagesPdf, qrModules } from '../form.js';
import { grayOf, eachPage } from '../okuyucu.js';
import { smsPhone } from './analiz.js';
import { remaining, countSheets, licenseReady, limitMessage } from '../erisim.js';
import { yoklamaPrims, readMarks, parseQr, qrText, pageCount, attendanceSummary, newCode, PER_PAGE, QRY, LABEL } from './yoklama.js';

const $ = (id) => document.getElementById(id);
const VENDOR = new URL('../../vendor/', import.meta.url).href;
const coll = new Intl.Collator('tr', { numeric: true });
const fail = (err) => { console.error(err); showError($('kp-error'), friendlyError(err)); };
const TR = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
const fileSafe = (s) => String(s).toLocaleLowerCase('tr-TR').replace(/[çğıöşüâîû]/g, (c) => TR[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'yoklama';
const dateTr = (d) => (d ? new Date(d + 'T12:00').toLocaleDateString('tr-TR') : '');
const recName = (r) => `${dateTr(r.tarih)} · ${r.sinif || 'Bütün öğrenciler'}${r.ders ? ' · ' + r.ders : ''}`;
// yerel gün (toISOString UTC verir; gece yarısından sonra bir önceki gün çıkar)
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
let students = [], recs = [], delArm = null;

async function load() {
  students = await DB.all('ogrenci');
  recs = (await DB.all('ayar')).filter((x) => String(x.id).startsWith('yoklama:')).sort((a, b) => String(b.tarih).localeCompare(String(a.tarih)) || String(b.olustu).localeCompare(String(a.olustu)));
  const sel = $('yk-sinif'), keep = sel.value; sel.textContent = ''; sel.add(new Option('Bütün öğrenciler', ''));
  for (const c of [...new Set(students.map((s) => s.sinif).filter(Boolean))].sort(coll.compare)) sel.add(new Option(c, c));
  if ([...sel.options].some((o) => o.value === keep)) sel.value = keep;
  if (!$('yk-tarih').value) $('yk-tarih').value = today();
  const ks = $('yk-kayit'), kk = ks.value; ks.textContent = '';
  for (const r of recs) ks.add(new Option(`${recName(r)}${(r.okunan && r.okunan.length) || r.elle ? '' : ' (okunmadı)'}`, r.id));
  if ([...ks.options].some((o) => o.value === kk)) ks.value = kk;
  $('yk-kayit-box').hidden = !recs.length;
  renderRec();
}

/** Yoklama formunun bir sayfasını kanvasa çizer (ppm: milimetre başına piksel). */
export async function pageCanvas(rec, page, ppm = 300 / 25.4) {
  const names = new Map(students.map((s) => [String(s.no), s.ad])), qrm = await qrModules(qrText(rec.kod, page));
  const c = makeCanvas(Math.round(O.PW * ppm), Math.round(O.PH * ppm)), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  for (const p of yoklamaPrims(rec, names, page, qrm)) {
    if (p.t === 'rect') { x.fillStyle = p.fill; x.fillRect(p.x * ppm, p.y * ppm, p.w * ppm, p.h * ppm); }
    else if (p.t === 'circle') { x.beginPath(); x.arc(p.cx * ppm, p.cy * ppm, p.r * ppm, 0, Math.PI * 2); if (p.fill) { x.fillStyle = p.fill; x.fill(); } x.strokeStyle = p.stroke; x.lineWidth = p.sw * ppm; x.stroke(); }
    else {
      x.fillStyle = p.color; x.font = `${p.weight} ${p.size * ppm}px Arial, Helvetica, sans-serif`;
      x.textAlign = p.anchor === 'end' ? 'right' : p.anchor === 'middle' ? 'center' : 'left'; if (p.max) x.fillText(p.s, p.x * ppm, p.y * ppm, p.max * ppm); else x.fillText(p.s, p.x * ppm, p.y * ppm);
    }
  }
  return c;
}

async function makeForm() {
  const sinif = $('yk-sinif').value, list = students.filter((s) => !sinif || s.sinif === sinif).sort((a, b) => coll.compare(a.sinif || '', b.sinif || '') || coll.compare(a.ad, b.ad));
  if (!list.length) { $('yk-info').textContent = 'Bu şubede öğrenci yok. Önce öğrenci listesini alın.'; return; }
  const rec = { id: '', kod: newCode(), tur: 'yoklama', sinif, tarih: $('yk-tarih').value || today(), ders: $('yk-ders').value.trim().slice(0, 40), nos: list.map((s) => String(s.no)), durum: {}, okunan: [], olustu: new Date().toISOString() };
  rec.id = `yoklama:${rec.kod}`;
  const pages = []; for (let p = 0; p < pageCount(rec); p++) pages.push(await pageCanvas(rec, p));
  await DB.put('ayar', rec);
  downloadBlob(await pagesPdf(pages, 0.9), `yoklama-${fileSafe(sinif || 'tum')}-${rec.tarih}.pdf`);
  $('yk-info').textContent = `${list.length} öğrencilik yoklama formu hazırlandı (${pages.length} sayfa). Doldurulup tarandıktan sonra "Taranan formları oku" ile okutun.`;
  await load(); $('yk-kayit').value = rec.id; renderRec();
}

async function decodeQr(g, w, h, H) {
  if (!window.jsQR) await loadScript(`${VENDOR}jsqr@1.4.0/jsQR.js`);
  const m = 3, cr = O.crop(g, w, h, H, { x: QRY.x - m, y: QRY.y - m, w: QRY.s + 2 * m, h: QRY.s + 2 * m }, 10);
  const rgba = new Uint8ClampedArray(cr.w * cr.h * 4);
  for (let i = 0; i < cr.g.length; i++) { rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = cr.g[i]; rgba[i * 4 + 3] = 255; }
  const code = window.jsQR(rgba, cr.w, cr.h, { inversionAttempts: 'dontInvert' });
  return code ? parseQr(code.data) : null;
}

/** Taranan dosyalardaki yoklama sayfalarını okur ve kayıtlara yazar. */
async function readFiles(files) {
  const byKod = new Map(recs.map((r) => [r.kod, r])), changed = new Set(), notes = [];
  let ok = 0, bad = 0, sup = 0, limit = 0;
  await licenseReady().catch(() => null);
  if (remaining() < 1 && !recs.some((r) => (r.okunan || []).length)) { showError($('kp-error'), limitMessage()); return; }
  for (const f of files) {
    await eachPage(f, async (c, label) => {
      const g = grayOf(c), r = O.readPage(g, c.width, c.height, { n: 1, choices: 4 });
      if (!r.ok) { bad++; notes.push(`${label}: ${r.error}`); return; }
      const q = await decodeQr(g, c.width, c.height, r.H);
      if (!q) { bad++; notes.push(`${label}: yoklama formunun karekodu okunamadı.`); return; }
      const rec = byKod.get(q.kod);
      if (!rec) { bad++; notes.push(`${label}: bu form bu bilgisayarda hazırlanmamış.`); return; }
      const okunmus = (rec.okunan || []).includes(q.page); // yeniden okutulan yoklama sayfası deneme hakkından düşmez
      if (!okunmus && remaining() < 1) { limit++; return; }
      const nos = rec.nos.slice(q.page * PER_PAGE, (q.page + 1) * PER_PAGE), marks = readMarks(g, c.width, c.height, r.H, nos.length);
      rec.durum = rec.durum || {}; rec.supheli = (rec.supheli || []).filter((no) => !nos.includes(no));
      nos.forEach((no, i) => {
        const m = marks[i];
        if (m.st === 'V') delete rec.durum[no]; else if (m.st !== '?') rec.durum[no] = m.st;
        if (m.supheli) { rec.supheli.push(no); sup++; }
      });
      rec.okunan = [...new Set([...(rec.okunan || []), q.page])].sort((a, b) => a - b);
      changed.add(rec); ok++; if (!okunmus) countSheets();
    });
  }
  for (const rec of changed) await DB.put('ayar', rec);
  $('yk-info').textContent = `${ok} yoklama sayfası okundu${bad ? `, ${bad} sayfa okunamadı` : ''}.${sup ? ` ${sup} satırda işaret belirsiz; aşağıdaki listede "kontrol" diye işaretlendi, durumu elle seçin.` : ''}${notes.length ? ' ' + notes.slice(0, 3).join(' ') : ''}`;
  if (limit) showError($('kp-error'), `${limit} yoklama sayfası okunmadı. ${limitMessage()}`);
  await load();
  const last = [...changed].pop(); if (last) { $('yk-kayit').value = last.id; renderRec(); }
}

function current() { return recs.find((r) => r.id === $('yk-kayit').value) || null; }

function renderRec() {
  const rec = current(), tb = $('yk-rows'); tb.textContent = ''; delArm = null; $('yk-sil').textContent = 'Kaydı sil';
  if (!rec) { $('yk-ozet-kayit').textContent = ''; return; }
  const byNo = new Map(students.map((s) => [String(s.no), s])), sup = new Set(rec.supheli || []), d = rec.durum || {};
  const cnt = { Y: 0, G: 0, I: 0 }; for (const no of rec.nos) if (d[no]) cnt[d[no]]++;
  const read = (rec.okunan && rec.okunan.length) || rec.elle;
  $('yk-ozet-kayit').textContent = read ? `${rec.nos.length} öğrenci: ${cnt.Y} yok, ${cnt.G} geç, ${cnt.I} izinli.${rec.okunan && rec.okunan.length && rec.okunan.length < pageCount(rec) ? ` ${pageCount(rec)} sayfadan ${rec.okunan.length} sayfa okundu.` : ''}${sup.size ? ` ${sup.size} satır kontrol bekliyor.` : ''}` : 'Bu form henüz okunmadı. Durumları elle de girebilirsiniz.';
  for (const no of rec.nos) {
    const st = byNo.get(no) || {}, tr = document.createElement('tr');
    const td = (t, cls) => { const x = document.createElement('td'); x.textContent = t; if (cls) x.className = cls; return x; };
    const sel = document.createElement('select'); sel.setAttribute('aria-label', `${st.ad || no} durumu`);
    for (const k of ['V', 'Y', 'G', 'I']) sel.add(new Option(LABEL[k], k));
    sel.value = d[no] || 'V';
    sel.addEventListener('change', async () => {
      rec.durum = rec.durum || {}; if (sel.value === 'V') delete rec.durum[no]; else rec.durum[no] = sel.value;
      rec.supheli = (rec.supheli || []).filter((x) => x !== no); rec.elle = true; // elle girilen yoklama da özete girer
      await DB.put('ayar', rec).catch(fail); renderRec();
    });
    const c = document.createElement('td'); c.append(sel);
    tr.append(td(no, 'n'), td(st.ad || 'kayıtsız'), td(st.sinif || ''), c, td(sup.has(no) ? 'kontrol' : '', sup.has(no) ? 'kp-flag' : ''));
    tb.append(tr);
  }
}

async function xlsxOf(aoa, name, sheet) {
  await loadScript(`${VENDOR}xlsx@0.20.3/xlsx.full.min.js`);
  const X = window.XLSX, wb = X.utils.book_new(); X.utils.book_append_sheet(wb, sheetOf(X, aoa), sheet);
  downloadBlob(new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), name);
}

async function absentXlsx() {
  const rec = current(); if (!rec) return;
  const byNo = new Map(students.map((s) => [String(s.no), s])), d = rec.durum || {};
  const rows = rec.nos.filter((no) => d[no]).map((no) => { const s = byNo.get(no) || {}; return [no, s.ad || '', s.sinif || '', LABEL[d[no]], s.veliTel || '', smsPhone(s.veliTel) ? `Sayın veli, ${s.ad || no} ${dateTr(rec.tarih)} tarihli ${rec.ders || 'derse'} ${d[no] === 'G' ? 'geç geldi' : d[no] === 'I' ? 'izinli olarak katılmadı' : 'katılmadı'}.` : '']; });
  if (!rows.length) { $('yk-info').textContent = 'Bu yoklamada gelmeyen, geç gelen ya da izinli öğrenci yok.'; return; }
  await xlsxOf([['No', 'Ad Soyad', 'Şube', 'Durum', 'Veli Telefonu', 'Veli mesajı'], ...rows], `gelmeyenler-${fileSafe(rec.sinif || 'tum')}-${rec.tarih}.xlsx`, 'Gelmeyenler');
}

async function summaryXlsx() {
  const from = $('yk-bas').value, to = $('yk-bit').value, sinif = $('yk-sinif').value;
  const sum = attendanceSummary(recs, from, to), byNo = new Map(students.map((s) => [String(s.no), s]));
  const rows = [...sum.entries()].map(([no, o]) => ({ no, s: byNo.get(no) || {}, o })).filter((x) => !sinif || x.s.sinif === sinif)
    .sort((a, b) => b.o.Y - a.o.Y || coll.compare(a.s.ad || a.no, b.s.ad || b.no));
  if (!rows.length) { $('yk-info').textContent = 'Seçilen tarih aralığında okunmuş yoklama yok.'; return; }
  await xlsxOf([['No', 'Ad Soyad', 'Şube', 'Yoklama sayısı', 'Yok', 'Geç', 'İzinli', 'Katılım %'], ...rows.map((x) => [x.no, x.s.ad || '', x.s.sinif || '', x.o.ders, x.o.Y, x.o.G, x.o.I, x.o.ders ? Math.round((x.o.ders - x.o.Y - x.o.I) / x.o.ders * 1000) / 10 : ''])], `devamsizlik-ozeti${sinif ? '-' + fileSafe(sinif) : ''}.xlsx`, 'Devamsızlık');
  $('yk-info').textContent = `${rows.length} öğrencinin devamsızlık özeti indirildi.`;
}

async function delRec() {
  const rec = current(); if (!rec) return;
  if (delArm !== rec.id) { delArm = rec.id; $('yk-sil').textContent = 'Silmek için tekrar basın'; return; }
  await DB.del('ayar', rec.id); $('yk-info').textContent = 'Yoklama kaydı silindi.'; await load();
}

$('yk-pdf').addEventListener('click', () => makeForm().catch(fail));
$('yk-file').addEventListener('change', () => { const fs = [...$('yk-file').files]; $('yk-file').value = ''; if (fs.length) readFiles(fs).catch(fail); });
$('yk-kayit').addEventListener('change', renderRec);
$('yk-gelmeyen').addEventListener('click', () => absentXlsx().catch(fail));
$('yk-ozet').addEventListener('click', () => summaryXlsx().catch(fail));
$('yk-sil').addEventListener('click', () => delRec().catch(fail));
$('yk-box').addEventListener('toggle', () => { if ($('yk-box').open) load().catch(fail); });
window.addEventListener('kp-reload', () => { if ($('yk-box').open) setTimeout(() => load().catch(fail), 50); });
