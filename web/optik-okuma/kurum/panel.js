// Optik Okuma Kurum Paneli: öğrenciler, sınavlar, okuma, sonuçlar/karne, analiz, içe aktarma, yedek.
// Bütün veri bu bilgisayarda (IndexedDB) tutulur; hiçbir şey sunucuya gönderilmez.
import { createDropzone, setProgress, downloadBlob, showError, friendlyError, loadScript, tick } from '../../assets/js/ba.js';
import * as O from '../logic.js';
import { formPdf, studentFormsPdf, makeCanvas } from '../form.js';
import { drawRow, pixelsOf } from '../okuyucu.js';
import { readSheet, readBatch } from '../okuma-havuzu.js';
import { seyrekCiz, gecDoldur } from './okuma-listesi.js';
import { initForms } from './formlar.js';
import { templateInfo } from '../sablon-okuyucu.js';
import { startCamera } from '../kamera.js';
import { bridgeStatus, bridgeScan, bridgePair, bridgeCaps } from '../kopru.js';
import * as DB from './db.js';
import { sheetOf } from './excel.js';
import { askPassword, yedekGovdesi } from './parola.js';
import * as otoYedek from './otoyedek.js';
import { TEMPLATES, tplById, sectionsText, SCORE_TYPES, loadParams } from './sablon.js';
import { parseKey, examType, inClass, matchNo, kisaNo, parseCsv, bookCount, bookletOpt, parseCancelled, parseAlt, evaluate, rank, averages, itemAnalysis, testStats, outcomeAnalysis, parseOutcomes, progressOf, studentsFromRows, parseDiploma, keyFromRows, ansToStr, keyOf, sameSheet, SAME_SHEET, absentees, gradeOf, otherLevels, outcomesFromRows, smsPhone, fillTemplate, effKey, binomUst, ayniEslesmemis } from './analiz.js';
import { reportData, parentLink, reportsPdf, scoreLabel } from './karne.js';
import { keyFor } from './kitapcik.js';
import { initKeyGrid } from './sinav-ui.js';
import { toggleBreakdown, pinDetail, shrinkImage, sheetGeo, SHRINK_W } from './dokum.js';
import { scoringChanged, keyChanges } from './takip.js';
import { studentCharts, showClassTrend } from './gelisim-ui.js';
import { fillTemplates, showTemplateNote } from './sablon-ui.js';
import { parseOpen, combined, testMaxOf } from './yazili.js';
import { parseQuestions, nextAnonNo } from './anket.js';
import { ranges } from './ogretmen.js';
import { fieldsFromDef, guessFields, parseDat } from './aktar.js';
import { initAktarim } from './aktarim-ui.js';
import { ogrenciAl, initYapistir } from './liste-ui.js';
import * as E from '../erisim.js';

const $ = (id) => document.getElementById(id);
const VENDOR = new URL('../../vendor/', import.meta.url).href;
const fmt = (x) => (x == null ? '–' : Number(x).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const pct = (x) => `%${Math.round(x * 100)}`;
const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
const trOf = (cells) => { const tr = document.createElement('tr'); for (const c of cells) tr.append(c instanceof Node ? c : el('td', c)); return tr; };
const tdN = (v) => el('td', v, 'n');
const collator = new Intl.Collator('tr', { numeric: true });
/** Bugünün yerel tarihi (toISOString UTC verir; gece yarısından sonra bir önceki gün çıkar). */
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const status = (m) => { $('kp-status').textContent = m || ''; };
// bildirim yazılınca birkaç saniye ekranın üstünde sabit durur: uzun formun altındaki düğmeye basan da görür
{
  let t = 0; const st = $('kp-status');
  new MutationObserver(() => { clearTimeout(t); st.classList.toggle('is-new', !!st.textContent); t = setTimeout(() => st.classList.remove('is-new'), 7000); }).observe(st, { childList: true, characterData: true, subtree: true });
}
const fail = (err) => { console.error(err); showError($('kp-error'), (err && err.message && /[çğıöşüÇĞİÖŞÜ]/.test(err.message)) ? err.message : friendlyError(err)); };

let students = [], exams = [], forms = [], kurum = { id: 'kurum', ad: '', logo: '' };

// yeni dosya seçilince önceki işin bildirimi ve hatası silinir; yeni sonuçla karışmasın
document.addEventListener('change', (e) => { if (e.target.type === 'file' && e.target.files.length && e.target.closest('.kp')) { status(''); showError($('kp-error'), null); } }, true);

/* ---------- sekmeler ---------- */
const tabs = Array.from(document.querySelectorAll('.kp-tabs [role=tab]'));
function selectTab(t, focus) {
  for (const x of tabs) { const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; $(x.getAttribute('aria-controls')).hidden = !on; }
  if (focus) t.focus();
  showTab(t);
  showError($('kp-error'), null);
  const id = t.id.slice(4);
  if (id !== 'okuma' && cam) stopCam(); // başka sekmedeyken kamera açık kalıp görünmeden kâğıt çekmesin
  if (id === 'sonuc') kayitSirasi.then(renderResults).catch(fail); // süren kontrol kaydı bitmeden eski sayılar gösterilmesin
  if (id === 'analiz') kayitSirasi.then(renderAnalysis).catch(fail);
  if (id === 'kurum') renderKurum();
}
// Seçilen sekme çubukta görünür olur; sayfa aşağı kaydırılmışsa bölümün başına dönülür. Adres (#okuma gibi)
// değiştiği için sayfa yenilenince aynı bölüm açılır.
const tabBar = document.querySelector('.kp-tabs');
function showTab(t) {
  tabBar.scrollLeft = t.offsetLeft - (tabBar.clientWidth - t.offsetWidth) / 2;
  const sec = $(t.getAttribute('aria-controls'));
  if (sec.getBoundingClientRect().top < tabBar.getBoundingClientRect().bottom) sec.scrollIntoView({ block: 'start', behavior: 'instant' });
  history.replaceState(history.state, '', `#${t.id.slice(4)}`);
}
function tabEdges() {
  tabBar.classList.toggle('has-left', tabBar.scrollLeft > 4);
  tabBar.classList.toggle('has-right', tabBar.scrollLeft + tabBar.clientWidth < tabBar.scrollWidth - 4);
}
tabBar.addEventListener('scroll', tabEdges, { passive: true });
new ResizeObserver(tabEdges).observe(tabBar);
tabs.forEach((t, i) => {
  t.addEventListener('click', () => { if (t.getAttribute('aria-selected') !== 'true') status(''); selectTab(t); }); // önceki bölümün bildirimi yeni bölümde kalmasın
  t.addEventListener('keydown', (e) => {
    const n = tabs.length, to = { ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    const nt = tabs[to];
    e.preventDefault(); nt.click(); nt.focus(); // tıklama: sekmenin kendi modülü de listesini yenilesin
  });
});

/* ---------- ortak: dosya okuma (CSV / Excel) ---------- */
async function rowsOfFile(file) {
  if (/\.xlsx?$/i.test(file.name)) {
    await loadScript(`${VENDOR}xlsx@0.20.3/xlsx.full.min.js`);
    const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
    return window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' });
  }
  let text = await file.text();
  if (text.includes('\uFFFD')) text = new TextDecoder('windows-1254').decode(await file.arrayBuffer());
  return parseCsv(text);
}
async function xlsxDownload(aoa, name, sheet, extra = []) {
  await loadScript(`${VENDOR}xlsx@0.20.3/xlsx.full.min.js`);
  const X = window.XLSX, wb = X.utils.book_new(), safe = (t) => String(t).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sayfa';
  X.utils.book_append_sheet(wb, sheetOf(X, aoa), safe(sheet));
  for (const [nm, a] of extra) X.utils.book_append_sheet(wb, sheetOf(X, a), safe(nm));
  downloadBlob(new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), name);
}
// Ondalık ayracı virgüldür: Türkçe Excel "3.5" yazan hücreyi 3 Mayıs tarihine çevirir.
// "=", "+", "-", "@" ile başlayan metni Excel formül sayar: dosyadan gelen bir ad formül olarak çalışmasın
const csvOf = (aoa) => '\uFEFF' + aoa.map((r) => r.map((c) => { c = typeof c === 'number' ? String(c).replace('.', ',') : String(c ?? ''); if (/^[=+\-@\t\r]/.test(c) && !/^[-+]?[\d.,]+$/.test(c)) c = `'${c}`; return /[;"\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c; }).join(';')).join('\r\n');
// dosya adları ASCII: bazı tarayıcı/sistem ayarlarında Türkçe harfli ad "download" olarak iniyor, SMS panelleri de ASCII ad bekliyor
const TR_ASCII = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
const fileSafe = (s) => String(s).toLocaleLowerCase('tr-TR').replace(/[çğıöşüâîû]/g, (c) => TR_ASCII[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sinav';

/* ---------- öğrenciler ---------- */
const sinifList = () => [...new Set(students.map((s) => s.sinif).filter(Boolean))].sort(collator.compare);
function fillSinifSelects() {
  const list = sinifList();
  for (const id of ['st-filter', 'rs-sinif', 'ex-form-sinif']) {
    const sel = $(id), cur = sel.value; sel.length = 1;
    for (const c of list) sel.add(new Option(c, c));
    sel.value = list.includes(cur) ? cur : '';
  }
  const dl = $('sinif-list'); dl.textContent = ''; for (const c of list) dl.append(new Option(c));
}
let editingStudent = null;
/** İki adımlı onay: ilk basışta düğme soruya döner, beş saniye içinde ikinci basışta true döner. */
function armed(b, ask) {
  if (b.dataset.sure) return true;
  const txt = b.textContent; b.dataset.sure = '1'; b.textContent = ask; b.classList.add('kp-danger');
  setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = txt; b.classList.remove('kp-danger'); } }, 5000);
  return false;
}
/**
 * Öğrencinin numarası değişince eski numarayla kayıtlı sonuçları, yazılı puanları ve salon yerini yeni numaraya taşır.
 * Yeni numarada zaten sonuç olan sınavlara dokunulmaz. Döner: { n: taşınan sonuç, clash: [sınav adı] }.
 */
async function renumber(from, to) {
  const res = await DB.all('sonuc'), move = [], clash = [];
  for (const x of await DB.all('sinav')) {
    const mine = res.filter((r) => r.sinavId === x.id && r.no === from), taken = res.some((r) => r.sinavId === x.id && r.no === to);
    if (mine.length && taken) { clash.push(x.ad); continue; }
    move.push(...mine.map((r) => ({ ...r, no: to })));
    let ch = false;
    for (const [k, box] of [['yaziliPuan', x.yaziliPuan], ['salon', x.salon && x.salon.atama]]) {
      if (!box || !(from in box) || to in box) continue;
      const { [from]: v, ...rest } = box, next = { ...rest, [to]: v }; ch = true;
      if (k === 'salon') x.salon = { ...x.salon, atama: next }; else x.yaziliPuan = next;
    }
    if (ch) await DB.put('sinav', x);
  }
  if (move.length) await DB.putMany('sonuc', move);
  await yoklamaNo(from, to);
  for (const s of session) if (s.ok && s.no === from && s.resultId != null && move.some((r) => r.id === s.resultId)) { s.no = to; if (s.kayit) s.kayit.no = to; }
  return { n: move.length, clash };
}
/** Yoklama kayıtlarında öğrencinin numarasını değiştirir; to verilmezse durumunu siler ve satırını boşaltır (satır sırası forma bağlıdır). */
async function yoklamaNo(from, to = null) {
  let n = 0;
  for (const r of await DB.all('ayar')) {
    if (!String(r.id).startsWith('yoklama:') || !(r.nos || []).some((x) => String(x) === from) || (to != null && r.nos.some((x) => String(x) === to))) continue;
    const { [from]: st, ...durum } = r.durum || {};
    if (to != null && st) durum[to] = st;
    await DB.put('ayar', { ...r, nos: r.nos.map((x) => (String(x) === from ? to ?? '–' : x)), durum, supheli: (r.supheli || []).filter((x) => String(x) !== from || to != null).map((x) => (String(x) === from ? to : x)) }); n++;
  }
  return n;
}
/** Öğrencinin bütün kayıtlarını siler: sonuçlar (kâğıt görüntüsüyle), yazılı puanı, salon yeri, yoklama. */
async function eraseRecords(no) {
  for (const r of (await DB.all('sonuc')).filter((x) => x.no === no)) { await DB.del('sonuc', r.id); sessionOf(r.id).forEach((s) => { s.silindi = true; s.no = ''; }); }
  for (const x of await DB.all('sinav')) {
    let ch = false;
    if (x.yaziliPuan && no in x.yaziliPuan) { const { [no]: _, ...rest } = x.yaziliPuan; x.yaziliPuan = rest; ch = true; }
    if (x.salon && x.salon.atama && no in x.salon.atama) { const { [no]: _, ...rest } = x.salon.atama; x.salon = { ...x.salon, atama: rest }; ch = true; }
    if (x.anahtarDegisim && (x.anahtarDegisim.degisen || []).some((c) => c.no === no)) { x.anahtarDegisim = { ...x.anahtarDegisim, degisen: x.anahtarDegisim.degisen.filter((c) => c.no !== no) }; ch = true; }
    if (ch) await DB.put('sinav', x);
  }
  await yoklamaNo(no);
}
const adParca = (t) => new Set(String(t || '').toLocaleLowerCase('tr-TR').split(/[^a-zçğıöşü]+/).filter((w) => w.length > 1));
/** İki ad açıkça farklı kişilere mi ait? (ortak tek sözcük yoksa) */
const baskaKisi = (a, b) => { const x = adParca(a), y = adParca(b); return x.size > 0 && y.size > 0 && ![...x].some((w) => y.has(w)); };
/**
 * Bir numaranın başka bir öğrenciye geçmesi eski sonuçları da ona geçirir. list: [{ no, ad, eskiAd }].
 * Döner: sonucu olan ve sahibi değişen numaralar [{ no, ad, eskiAd, n }] (silinmiş öğrencinin sonuçları dahil).
 */
async function sahipDegisen(list) {
  const res = await DB.all('sonuc');
  return list.map((x) => ({ ...x, n: res.filter((r) => r.no === x.no && (x.eskiAd ? baskaKisi(x.eskiAd, x.ad) : r.sahipSilindi)).length })).filter((x) => x.n);
}
const sahipSor = (l) => window.confirm(`${l.slice(0, 5).map((x) => `${x.no}: ${x.eskiAd || 'silinmiş öğrenci'} → ${x.ad} (${x.n} sonuç)`).join('\n')}${l.length > 5 ? `\n… ve ${l.length - 5} numara daha` : ''}\n\nBu numaralarla kayıtlı eski sınav sonuçları yeni ada geçecek. Aynı öğrenciyse Tamam'a basın. Farklı öğrenciyse İptal'e basıp yeni öğrenciye başka numara verin ya da eski öğrenciyi sonuçlarıyla birlikte silin.`);
const sahipBirak = async (nos) => { const l = (await DB.all('sonuc')).filter((r) => r.sahipSilindi && nos.includes(r.no)); if (l.length) await DB.putMany('sonuc', l.map(({ sahipSilindi, ...r }) => r)); };
const dipText = (d) => (d == null ? '' : Number(d).toLocaleString('tr-TR', { maximumFractionDigits: 3 }));
function renderStudents() {
  const f = $('st-filter').value, q = $('st-search').value.trim().toLocaleLowerCase('tr-TR'), tb = $('st-rows'); tb.textContent = '';
  const list = students.filter((s) => (!f || s.sinif === f) && (!q || s.ad.toLocaleLowerCase('tr-TR').includes(q) || s.no.includes(q)))
    .sort((a, b) => collator.compare(a.sinif || '', b.sinif || '') || collator.compare(a.no, b.no));
  for (const s of list.slice(0, 1000)) {
    const act = el('td'), e = el('button', 'Düzenle', 'kp-link'), d = el('button', 'Sil', 'kp-link');
    e.type = d.type = 'button'; e.setAttribute('aria-label', `${s.ad} düzenle`); d.setAttribute('aria-label', `${s.ad} sil`);
    e.addEventListener('click', () => editStudent(s));
    d.addEventListener('click', async () => {
      if (!armed(d, 'Silinsin mi? Evet')) return;
      try {
        const res = (await DB.all('sonuc')).filter((r) => r.no === s.no);
        const hepsi = res.length > 0 && window.confirm(`${s.ad} (${s.no}) için ${res.length} sınav sonucu kayıtlı. Sonuçları, kâğıt görüntüleri, yazılı puanları ve yoklama kayıtları da silinsin mi?\n\nTamam: hepsi silinir, geri alınamaz.\nİptal: öğrenci listeden silinir, sonuçlar numarasıyla kalır.`);
        await DB.del('ogrenci', s.id);
        if (hepsi || !res.length) await eraseRecords(s.no); else await DB.putMany('sonuc', res.map((r) => ({ ...r, sahipSilindi: true })));
        if (editingStudent && editingStudent.id === s.id) resetStudentForm();
        await loadAll(); status(hepsi ? `${s.ad} bütün kayıtlarıyla silindi.` : `${s.ad} silindi.${res.length ? ' Sınav sonuçları numarasıyla kayıtlı kalır.' : ''}`);
      } catch (err) { fail(err); }
    });
    act.append(e, d);
    tb.append(trOf([tdN(s.no), s.ad, s.sinif || '', s.veliTel || '', tdN(s.diploma == null ? '' : `${dipText(s.diploma)}${s.yerlesmis ? ' (Y)' : ''}`), act]));
  }
  if (students.length && !list.length) { const td = el('td', 'Bu aramaya uyan öğrenci yok.', 'kp-muted'); td.colSpan = 6; tb.append(trOf([td])); }
  $('st-export').disabled = !students.length;
  $('st-count').textContent = students.length ? `${list.length} öğrenci gösteriliyor (toplam ${students.length}).${list.length > 1000 ? ' İlk 1000 satır gösterildi; aramayı daraltın.' : ''}` : 'Henüz öğrenci yok. Excel ya da CSV dosyasından alın veya tek tek ekleyin.';
}
function editStudent(s) {
  editingStudent = s; $('st-no').value = s.no; $('st-ad').value = s.ad; $('st-sinif').value = s.sinif || ''; $('st-tel').value = s.veliTel || '';
  $('st-dip').value = dipText(s.diploma); $('st-yer').checked = !!s.yerlesmis;
  $('st-form-title').textContent = `Öğrenciyi düzenle: ${s.ad}`; $('st-save').textContent = 'Güncelle'; $('st-cancel').hidden = false; $('st-ad').focus();
}
function resetStudentForm() { editingStudent = null; $('st-form').reset(); $('st-form-title').textContent = 'Yeni öğrenci'; $('st-save').textContent = 'Ekle'; $('st-cancel').hidden = true; }
$('st-cancel').addEventListener('click', resetStudentForm);
$('st-form').addEventListener('submit', async (e) => {
  e.preventDefault(); showError($('kp-error'), null);
  const no = $('st-no').value.trim(), ad = $('st-ad').value.trim();
  if (!/^\d{1,6}$/.test(no)) { showError($('kp-error'), 'Öğrenci numarası 1–6 haneli bir sayı olmalı; cevap kâğıdında 6 hane kodlanabilir.'); return; }
  const other = students.find((s) => s.no === no && (!editingStudent || s.id !== editingStudent.id));
  if (other) { showError($('kp-error'), `${no} numarası ${other.ad} adına kayıtlı.`); return; }
  if (!editingStudent && E.studentRoom(students) < 1) { showError($('kp-error'), `Yeni öğrenci eklenemedi: ${E.studentMessage()}`); return; }
  const dipRaw = $('st-dip').value.trim(), dip = parseDiploma(dipRaw);
  if (dipRaw && dip == null) { showError($('kp-error'), 'Diploma notu 0 ile 100 arasında bir sayı olmalı (ör. 84,5).'); return; }
  const rec = { ...(editingStudent || {}), no, ad, sinif: $('st-sinif').value.trim(), veliTel: $('st-tel').value.trim() };
  if (dip == null) delete rec.diploma; else rec.diploma = dip;
  if ($('st-yer').checked) rec.yerlesmis = true; else delete rec.yerlesmis;
  try {
    const yeniNo = !editingStudent || editingStudent.no !== no;
    const sahip = await sahipDegisen([{ no, ad, eskiAd: yeniNo ? '' : editingStudent.ad }]);
    if (sahip.length && !sahipSor(sahip)) return;
    await DB.put('ogrenci', rec); await sahipBirak([no]); let note = '';
    if (editingStudent && editingStudent.no !== no) {
      const m = await renumber(editingStudent.no, no);
      note = `${m.n ? ` ${m.n} sınav sonucu yeni numaraya taşındı.` : ''}${m.clash.length ? ` Şu sınavlarda ${no} numarasına ait başka bir sonuç var, taşınmadı: ${m.clash.join(', ')}.` : ''}`;
    }
    status(`${ad} ${editingStudent ? 'güncellendi' : 'eklendi'}.${note}`); resetStudentForm(); await loadAll(); $('st-no').focus();
  } catch (err) { fail(err); }
});
$('st-filter').addEventListener('change', renderStudents);
$('st-search').addEventListener('input', renderStudents);
async function listeyiAl(kaynak) {
  try {
    const al = await ogrenciAl(kaynak, students);
    if (!al) { $('st-import-info').textContent = 'Liste alınmadı; hiçbir öğrenci değiştirilmedi.'; return; }
    const { list, errors, note } = al;
    const byNo = new Map(students.map((s) => [s.no, s])); let add = 0, upd = 0, over = 0; const room = E.studentRoom(students);
    const recs = list.flatMap((s) => {
      const old = byNo.get(s.no);
      if (old) { upd++; return [{ ...old, ...s, sinif: s.sinif || old.sinif, veliTel: s.veliTel || old.veliTel }]; }
      if (add >= room) { over++; return []; }
      add++; return [s];
    });
    if (!recs.length && over) throw new Error(`Yeni öğrenci eklenemedi: ${E.studentMessage()}`);
    if (!recs.length) throw new Error(errors.length ? `${errors.slice(0, 3).join(' ')} Sütunların sırası için "Boş liste örneği"ni indirin.` : 'Dosyada öğrenci satırı bulunamadı.');
    const sahip = await sahipDegisen(recs.map((s) => ({ no: s.no, ad: s.ad, eskiAd: (byNo.get(s.no) || {}).ad || '' })));
    if (sahip.length && !sahipSor(sahip)) { $('st-import-info').textContent = 'Liste alınmadı; hiçbir öğrenci değiştirilmedi.'; return; }
    await DB.putMany('ogrenci', recs); await sahipBirak(recs.map((s) => s.no));
    $('st-import-info').textContent = `${add} öğrenci eklendi, ${upd} öğrenci güncellendi.${errors.length ? ` ${errors.length} satır atlandı: ${errors.slice(0, 3).join(' ')}${errors.length > 3 ? ' …' : ''}` : ''}${over ? ` ${over} öğrenci eklenmedi: ${E.studentMessage()}` : ''}${note}`;
    await loadAll();
  } catch (err) { console.error(err); showError($('kp-error'), `Öğrenci listesi alınamadı. ${/[çğıöşüÇĞİÖŞÜ]/.test((err && err.message) || '') ? err.message : 'No, Ad Soyad ve Sınıf başlıkları olan bir Excel ya da CSV dosyası seçin.'}`); }
}
$('st-file').addEventListener('change', () => { const f = $('st-file').files[0]; $('st-file').value = ''; if (f) listeyiAl(f); });
initYapistir((text) => listeyiAl(text));
$('st-sample').addEventListener('click', () => {
  xlsxDownload([['No', 'Ad Soyad', 'Sınıf', 'Veli Telefonu', 'Diploma Notu']], 'ogrenci-listesi-ornegi.xlsx', 'Öğrenciler', [['Açıklama', [
    ['Sütun', 'Nasıl doldurulur'], ['No', 'Zorunlu. 1–6 haneli sayı; her öğrencide farklı olmalı.'], ['Ad Soyad', 'Zorunlu.'], ['Sınıf', 'İsteğe bağlı. Ör. 11-A'],
    ['Veli Telefonu', 'İsteğe bağlı. Ör. 05xx xxx xx xx'], ['Diploma Notu', 'İsteğe bağlı. 0–100 arası; yalnızca yerleştirme puanı için kullanılır.'],
  ]]]).then(() => status('Boş liste örneği indirildi. "Öğrenciler" sayfasını doldurup "Excel / CSV\'den al" ile yükleyin.')).catch(fail);
});
$('st-export').addEventListener('click', () => {
  const aoa = [['No', 'Ad Soyad', 'Sınıf', 'Veli Telefonu', 'Diploma Notu', 'Önceki Yıl Yerleşti'], ...students.slice().sort((a, b) => collator.compare(a.no, b.no)).map((s) => [s.no, s.ad, s.sinif || '', s.veliTel || '', s.diploma ?? '', s.yerlesmis ? 'Evet' : ''])];
  xlsxDownload(aoa, 'ogrenci-listesi.xlsx', 'Öğrenciler').catch(fail);
});

/* ---------- sınavlar ---------- */
fillTemplates($('ex-tpl'));
for (const [id, t] of Object.entries(SCORE_TYPES)) $('ex-score').add(new Option(t.ad, id));
let editingExam = null, resultCounts = new Map();
const examLabel = (x) => `${x.ad}${x.tarih ? ' · ' + new Date(x.tarih).toLocaleDateString('tr-TR') : ''}`;
const formOf = (x) => (x && x.formId ? forms.find((f) => f.id === x.formId) || null : null);
function fillFormSelect() {
  const sel = $('ex-formid'), cur = sel.value; sel.length = 1;
  for (const f of forms) sel.add(new Option(f.ad, String(f.id)));
  if (forms.some((f) => String(f.id) === cur)) sel.value = cur;
}
/** Seçilen form şablonuna göre soru/şık/kitapçık ayarını uyarlar ve 4D1A formu düğmelerini gizler. */
function applyFormChoice(fromUser) {
  const f = forms.find((x) => String(x.id) === $('ex-formid').value) || null;
  $('ex-form-own').hidden = !!f; $('ex-form-note').hidden = !f;
  if (!f) return;
  const info = templateInfo(f);
  $('ex-form-note').textContent = `Bu sınav "${f.ad}" formuyla okunur (${info.n} soru, ${info.choices} şık${info.kitapcik ? ', kitapçık ' + info.kitapcik.secenek.split('').join('/') : ''}${info.numara ? '' : ', numara alanı yok: öğrenci okumadan sonra elle seçilir'}). Kâğıtları yayınevinden ya da kendi baskınızdan kullanın.`;
  if (fromUser) {
    if ((parseInt($('ex-n').value, 10) || 0) > info.n || !$('ex-n').value) $('ex-n').value = String(info.n);
    $('ex-choices').value = String(info.choices >= 5 ? 5 : 4);
    if (info.kitapcik) { $('ex-booklet').checked = true; $('ex-books').value = info.kitapcik.secenek.length === 4 ? '4' : '2'; }
    examFormInfo();
  }
}
function fillExamSelects() {
  const sorted = exams.slice().sort((a, b) => String(b.tarih || '').localeCompare(String(a.tarih || '')) || b.id - a.id);
  for (const id of ['rd-exam', 'rs-exam', 'an-exam', 'im-exam']) {
    const sel = $(id), cur = sel.value; sel.length = 0;
    if (!sorted.length) sel.add(new Option('Önce Sınavlar sekmesinden bir sınav ekleyin', ''));
    for (const x of sorted) sel.add(new Option(examLabel(x), String(x.id)));
    if (sorted.some((x) => String(x.id) === cur)) sel.value = cur;
  }
}
function renderExams() {
  const tb = $('ex-rows'); tb.textContent = '';
  const sorted = exams.slice().sort((a, b) => String(b.tarih || '').localeCompare(String(a.tarih || '')) || b.id - a.id);
  for (const x of sorted) {
    const act = el('td'), open = el('button', 'Düzenle', 'kp-link'), read = el('button', 'Oku', 'kp-link'), res = el('button', 'Sonuçlar', 'kp-link'), copy = el('button', 'Kopyala', 'kp-link'), del = el('button', 'Sil', 'kp-link');
    [open, read, res, copy, del].forEach((b) => { b.type = 'button'; });
    for (const [b, ad] of [[open, 'düzenle'], [read, 'kâğıtlarını oku'], [res, 'sonuçları'], [copy, 'kopyala'], [del, 'sil']]) b.title = `${x.ad}: ${ad}`;
    copy.title = 'Aynı ayarlarla yeni sınav açar; cevap anahtarı ve sonuçlar kopyalanmaz';
    open.addEventListener('click', () => { if (leaveExam()) openExam(x); });
    copy.addEventListener('click', () => { if (leaveExam()) copyExam(x); });
    read.addEventListener('click', () => { $('rd-exam').value = String(x.id); selectTab($('tab-okuma')); });
    res.addEventListener('click', () => { $('rs-exam').value = String(x.id); selectTab($('tab-sonuc')); });
    del.addEventListener('click', async () => {
      if (!armed(del, 'Sonuçlarıyla birlikte silinsin mi? Evet')) return;
      await DB.deleteExam(x.id); dropSession((s) => s.examId === x.id); if (editingExam && editingExam.id === x.id) { editingExam = null; $('ex-form').hidden = true; } await loadAll(); status(`"${x.ad}" ve sonuçları silindi.`);
    });
    act.append(open, read, res, copy, del);
    tb.append(trOf([x.ad, x.tarih ? new Date(x.tarih).toLocaleDateString('tr-TR') : '', tplById(x.sablon).ad.replace(/ \(.*/, ''), tdN(x.n), tdN(resultCounts.get(x.id) || 0), keyState(x), act]));
  }
  if (!exams.length) { const td = el('td', 'Henüz sınav yok. "Yeni sınav" ile başlayın; TYT, AYT, LGS gibi hazır şablonlar var.', 'kp-muted'); td.colSpan = 7; tb.append(trOf([td])); }
}
/** Listede anahtarın durumu: okumadan önce eksik anahtar burada görünsün. */
function keyState(x) {
  if (x.anket) return el('td', 'Anket');
  const books = x.booklet ? (x.books === 4 ? 'ABCD' : 'AB') : 'A';
  const eksik = Array.from(books).filter((L) => (x[`key${L}`] || '').replace(/-/g, '').length < x.n || x[`key${L}`].length !== x.n);
  if (!eksik.length) return el('td', 'Tamam');
  return el('td', books.length > 1 ? `Eksik: ${eksik.join(', ')}` : (x.keyA || '').replace(/-/g, '') ? `Eksik: ${x.keyA.replace(/-/g, '').length} / ${x.n}` : 'Girilmedi', 'kp-flag');
}
const keyClean = (v) => parseKey(v).key;
/* cevap anahtarı önizlemesi: en son yazılan kitapçığın anahtarını gösterir */
let keyShown = 'A';
const keyGrid = initKeyGrid($('ex-keygrid'), (k) => { $(`ex-key${keyShown}`).value = k; examFormInfo(); });
for (const L of 'ABCD') {
  $(`ex-key${L}`).addEventListener('focus', () => { if (keyShown !== L) { keyShown = L; examFormInfo(); } });
  // numaralı ya da boşluklu yazım, alandan çıkınca düz anahtara çevrilir
  $(`ex-key${L}`).addEventListener('change', () => { const b = $(`ex-key${L}`), r = parseKey(b.value); if (b.value !== r.key) { b.value = r.key; if (!r.atlanan.length) examFormInfo(); } });
}
/** Anahtarın sorunları: uzunluk ve sınavda olmayan şık. */
function keyProblem(k, n, choices) {
  if (!k) return '';
  const fazla = Array.from(k).findIndex((c) => c !== '-' && c.charCodeAt(0) - 65 >= choices);
  if (fazla >= 0) return `${fazla + 1}. soruda ${k[fazla]} var, sınav ${choices} şıklı.`;
  if (k.length !== n) return `Soru sayısıyla aynı olmalı: ${k.length < n ? `${n - k.length} cevap eksik` : `${k.length - n} cevap fazla`}.`;
  const bos = (k.match(/-/g) || []).length; return bos ? `${bos} soru boş (ilk boş: ${k.indexOf('-') + 1}. soru).` : '';
}
function yaziliInfo() {
  const r = parseOpen($('ex-yazili').value), sum = r.list.reduce((t, q) => t + q.max, 0);
  const tm = $('ex-testmax').value === '' ? Math.max(0, 100 - sum) : Number($('ex-testmax').value);
  $('ex-yazili-info').textContent = [r.list.length ? `${r.list.length} açık uçlu soru, toplam ${String(sum).replace('.', ',')} puan; test bölümü ${String(tm).replace('.', ',')} puan, sınav ${String(sum + tm).replace('.', ',')} puan üzerinden. Puanlar Sonuçlar sekmesinde girilir.` : '', ...r.errors].filter(Boolean).join(' ');
  return r;
}
$('ex-yazili').addEventListener('input', yaziliInfo); $('ex-testmax').addEventListener('input', yaziliInfo);
function examFormInfo() {
  showTemplateNote($('ex-tpl'));
  yaziliInfo();
  const an = $('ex-anket').checked; $('ex-anket-field').hidden = $('ex-olcek-field').hidden = !an;
  if (an) { const qs = parseQuestions($('ex-anket-sorular').value); if (qs.length >= 5) $('ex-n').value = String(qs.length); $('ex-anket-info').textContent = qs.length ? `${qs.length} soru.${qs.length < 5 ? ' Optik form en az 5 soruluk; eksik sorular boş kalır.' : ''} Öğrenciler kişiye özel olmayan boş formu kullanır; numara alanı boş bırakılır.` : 'Soruları yazın.'; }
  const n = Math.max(5, Math.min(O.MAXQ, parseInt($('ex-n').value, 10) || 40)), booklet = $('ex-booklet').checked, four = booklet && $('ex-books').value === '4';
  $('ex-books-field').hidden = !booklet; $('ex-keyB-field').hidden = !booklet; $('ex-keyC-field').hidden = !four; $('ex-keyD-field').hidden = !four;
  $('ex-keyA-label').textContent = booklet ? 'A kitapçığı anahtarı' : 'Cevap anahtarı';
  const ch = Number($('ex-choices').value);
  for (const L of 'ABCD') {
    const r = parseKey($(`ex-key${L}`).value), pr = keyProblem(r.key, n, ch), info = $(`ex-key${L}-info`);
    info.textContent = r.key ? [`${r.key.length} / ${n} soru girildi.`, pr, r.atlanan.length ? `Tanınmayan işaret boş bırakıldı: ${[...new Set(r.atlanan)].slice(0, 5).join(', ')}.` : ''].filter(Boolean).join(' ') : 'Anahtar girilmeden sonuçlar hesaplanmaz.';
    info.classList.toggle('is-bad', !!pr || r.atlanan.length > 0);
  }
  for (const L of 'ABCD') $(`ex-key${L}`).closest('.ba-field').hidden = an || (L === 'B' && !booklet) || ('CD'.includes(L) && !four);
  const sec = O.parseSections($('ex-sections').value, n);
  $('ex-sections-info').textContent = [sec.sections.map((x) => `${x.name}: ${x.to - x.from + 1}`).join(' · '), ...sec.errors].filter(Boolean).join(' ') || 'Ders yazılmazsa yalnızca toplam net hesaplanır.';
  const k = parseOutcomes($('ex-kazanim').value, n);
  const cnt = k.list.filter(Boolean).length;
  const ip = parseCancelled($('ex-iptal').value, n, booklet ? (four ? 4 : 2) : 0), ipN = Object.values(ip.map).reduce((a, x) => a + x.length, 0);
  const tekTaraf = booklet && !(editingExam && editingExam.sira && Object.keys(editingExam.sira).length) && ip.map.A && ip.map.A.length && !Object.keys(ip.map).some((L) => L !== 'A');
  $('ex-iptal-info').textContent = ip.errors.length ? ip.errors.join(' ') : ipN ? `İptal: ${Object.entries(ip.map).map(([L, q]) => `${booklet ? L + ' kitapçığı ' : ''}${q.join(', ')}`).join(' · ')}. Kaydedince bütün sonuçlar yeniden hesaplanır.${tekTaraf ? ' Dikkat: kitapçık anahtarları elle girildiği için iptal yalnızca A kitapçığına uygulanır. Aynı sorunun öteki kitapçıklardaki numarasını da yazın ("B: 7").' : ''}` : '';
  const al = parseAlt($('ex-alt').value, n, booklet ? (four ? 4 : 2) : 0, Number($('ex-choices').value)), alN = Object.values(al.map).reduce((a, x) => a + Object.keys(x).length, 0);
  $('ex-alt-info').textContent = al.errors.length ? al.errors.join(' ') : alN ? `Birden çok doğru: ${Object.entries(al.map).map(([L, m]) => `${booklet ? L + ' kitapçığı ' : ''}${Object.entries(m).map(([q, ls]) => `${q}. soru ${ls.split('').join(' ya da ')}`).join(', ')}`).join(' · ')}. Anahtardaki şık da doğru sayılır.${booklet && al.map.A && !Object.keys(al.map).some((L) => L !== 'A') && !(editingExam && editingExam.sira && Object.keys(editingExam.sira).length) ? ' Dikkat: kitapçık anahtarları elle girildiği için bu yalnızca A kitapçığına uygulanır. Aynı sorunun öteki kitapçıklardaki numarasını da yazın ("B: 7=AC").' : ''}${booklet && al.map.A && editingExam && editingExam.sira ? ' A için yazılanlar panelde hazırlanan öteki kitapçıklara kendi soru ve şık sırasıyla uygulanır.' : ''}` : '';
  $('ex-kazanim-info').textContent = k.errors.length ? k.errors.join(' ') : cnt ? `${cnt} soruya kazanım atandı.` : '';
  if ($(`ex-key${keyShown}`).closest('.ba-field').hidden) keyShown = 'A';
  if (an) $('ex-keygrid').hidden = true;
  else keyGrid.render({ key: keyClean($(`ex-key${keyShown}`).value), n, choices: ch, sections: sec.sections, title: booklet ? `${keyShown} kitapçığı` : 'Cevap anahtarı' });
  // kapalı bölümlerin içinde ne olduğu başlıkta yazar
  const yz = parseOpen($('ex-yazili').value).list.length;
  for (const [id, t] of [['iptal', [ipN && `${ipN} iptal`, alN && `${alN} çok doğrulu`].filter(Boolean).join(', ')], ['kazanim', cnt ? `${cnt} soru` : ''], ['yazili', yz ? `${yz} soru` : ''], ['anket', an ? 'açık' : '']]) $(`ex-more-${id}`).querySelector('.kp-sum').textContent = t ? `· ${t}` : '';
}
function applyTemplate(t) {
  $('ex-n').value = t.n; $('ex-choices').value = String(t.choices); $('ex-penalty').value = String(t.penalty);
  $('ex-sections').value = sectionsText(t); $('ex-score').value = t.puan || '';
  examFormInfo();
}
function openExam(x) {
  editingExam = x || null; basilanKod.clear(); const f = $('ex-form'); f.hidden = false; f.reset();
  $('ex-form-title').textContent = x ? `Sınavı düzenle: ${x.ad}` : 'Yeni sınav';
  if (x) {
    $('ex-tpl').value = x.sablon || 'serbest'; $('ex-ad').value = x.ad; $('ex-tarih').value = x.tarih || ''; $('ex-n').value = x.n;
    $('ex-choices').value = String(x.choices); $('ex-penalty').value = String(x.penalty); $('ex-score').value = x.scoreType || '';
    $('ex-booklet').checked = !!x.booklet; $('ex-sections').value = (x.sections || []).map((s) => `${s.name} ${s.from}-${s.to}`).join('\n');
    $('ex-books').value = x.books === 4 ? '4' : '2';
    for (const L of 'ABCD') $(`ex-key${L}`).value = x[`key${L}`] || '';
    $('ex-kazanim').value = (x.kazanimText || '');
    $('ex-iptal').value = x.iptalText || ''; $('ex-iptal-kural').value = x.iptalKural || ''; $('ex-alt').value = x.altText || '';
    $('ex-anket').checked = !!x.anket; $('ex-anket-sorular').value = (x.anketSorular || []).join('\n'); $('ex-olcek').value = x.olcek || 'katilim';
    $('ex-yazili').value = (x.yazili || []).map((q) => `${q.ad}: ${String(q.max).replace('.', ',')}`).join('\n'); $('ex-testmax').value = x.testMax ?? '';
    $('ex-formid').value = x.formId && forms.some((f) => f.id === x.formId) ? String(x.formId) : '';
    examFormInfo();
  } else { $('ex-tarih').value = today(); $('ex-iptal-kural').value = 'olcekle'; applyTemplate(tplById('serbest')); }
  if (!x) $('ex-formid').value = '';
  applyFormChoice(false);
  for (const id of ['iptal', 'kazanim', 'yazili', 'anket']) $(`ex-more-${id}`).open = !!$(`ex-more-${id}`).querySelector('.kp-sum').textContent;
  examSaved = examState();
  $('ex-ad').focus(); f.scrollIntoView({ block: 'start' });
}
/* kaydedilmemiş değişiklik denetimi */
let examSaved = '';
const examState = () => JSON.stringify(Array.from($('ex-form').elements).filter((e) => e.id && e.type !== 'file' && e.id !== 'ex-form-sinif').map((e) => (e.type === 'checkbox' ? e.checked : e.value)));
const examDirty = () => !$('ex-form').hidden && examState() !== examSaved;
const leaveExam = () => !examDirty() || window.confirm('Açık sınav formundaki değişiklikler kaydedilmedi. Kaydetmeden devam edilsin mi?');
window.addEventListener('beforeunload', (e) => { if (examDirty()) { e.preventDefault(); e.returnValue = ''; } });
/** Aynı ayarlarla yeni sınav: anahtar, iptal, kazanım, salon ve sonuç taşınmaz; addaki son sayı bir artar. */
/* Formun karekodundaki sınav kodu ad ve tarihten üretilir. Form basıldıktan sonra ad ya da tarih değişirse eski kod
 * sınavda (`eskiKod`) saklanır ve geçerli sayılır; o kod artık başka bir sınavın kendi koduysa sayılmaz. */
const kodOf = (x) => O.examCode(x.ad, x.tarih);
const kodUyar = (ex, kod) => kod === kodOf(ex) || ((ex.eskiKod || []).includes(kod) && !exams.some((y) => y.id !== ex.id && kodOf(y) === kod));
const basilanKod = new Set(); // açık formdan kaydedilmeden basılan formların kodları
function copyExam(x) {
  const ad = /\d+(?=\D*$)/.test(x.ad) ? x.ad.replace(/\d+(?=\D*$)/, (d) => String(+d + 1)) : `${x.ad} (yeni)`.slice(0, 40);
  openExam({ ...x, keyA: '', keyB: '', keyC: '', keyD: '', iptalText: '', altText: '', kazanimText: '', tarih: today(), ad });
  editingExam = null; $('ex-form-title').textContent = `Yeni sınav (${x.ad} ayarlarıyla)`; examFormInfo(); examSaved = '';
  status(`"${x.ad}" ayarları kopyalandı. Cevap anahtarını girip kaydedin.`);
}
$('ex-formid').addEventListener('change', () => applyFormChoice(true));
$('ex-new').addEventListener('click', () => { if (leaveExam()) openExam(null); });
$('ex-cancel').addEventListener('click', () => { if (!leaveExam()) return; $('ex-form').hidden = true; editingExam = null; });
$('ex-tpl').addEventListener('change', () => { const t = tplById($('ex-tpl').value); applyTemplate(t); if (!$('ex-ad').value) $('ex-ad').value = t.ad.replace(/ \(.*/, ''); });
['ex-n', 'ex-keyA', 'ex-keyB', 'ex-keyC', 'ex-keyD', 'ex-sections', 'ex-kazanim', 'ex-iptal', 'ex-alt'].forEach((id) => $(id).addEventListener('input', examFormInfo));
$('ex-booklet').addEventListener('change', examFormInfo); $('ex-choices').addEventListener('change', examFormInfo);
$('ex-anket').addEventListener('change', examFormInfo); $('ex-anket-sorular').addEventListener('input', examFormInfo);
$('ex-books').addEventListener('change', examFormInfo);
$('ex-keyfile').addEventListener('change', async () => {
  const f = $('ex-keyfile').files[0]; $('ex-keyfile').value = ''; if (!f) return;
  try {
    const key = keyFromRows(await rowsOfFile(f));
    if (!key) throw new Error('Dosyada cevap anahtarı bulunamadı. Tek hücrede "ABCD…" ya da her satırda soru numarası ve cevap olmalı.');
    // sıradaki boş anahtar alanına yazılır (A, sonra görünürse B, C, D)
    const ids = ['ex-keyA', 'ex-keyB', 'ex-keyC', 'ex-keyD'].filter((id) => id === 'ex-keyA' || !$(`${id}-field`).hidden);
    const target = ids.find((id) => !keyClean($(id).value)) || ids[ids.length - 1];
    $(target).value = key; examFormInfo(); status(`Anahtar dosyadan alındı (${key.length} soru).`);
  } catch (err) { fail(err); }
});
$('ex-kazfile').addEventListener('change', async () => {
  const f = $('ex-kazfile').files[0]; $('ex-kazfile').value = ''; if (!f) return;
  try {
    const n = Math.max(5, Math.min(O.MAXQ, parseInt($('ex-n').value, 10) || 40));
    const r = outcomesFromRows(await rowsOfFile(f), n);
    if (!r.count && !r.key) throw new Error(r.errors[0] || 'Dosyada kazanım bulunamadı.');
    const done = [];
    if (r.count) { $('ex-kazanim').value = r.kazanimText; done.push(`${r.count} sorunun kazanımı`); }
    if (r.key && !keyClean($('ex-keyA').value)) { $('ex-keyA').value = r.key; done.push('cevap anahtarı'); }
    if (r.sectionsText && !$('ex-sections').value.trim()) { $('ex-sections').value = r.sectionsText; done.push('ders aralıkları'); }
    examFormInfo();
    status(`Dosyadan alındı: ${done.join(', ')}.${r.note ? ' ' + r.note : ''}${r.errors.length ? ` ${r.errors.length} satır atlandı.` : ''}`);
  } catch (err) { fail(err); }
});
/** Formdaki bilgilerden sınav kaydı. Ders kodları şablondaki ders adlarıyla eşleştirilir (puan türü için). */
function examFromForm() {
  const n = Math.max(5, Math.min(O.MAXQ, parseInt($('ex-n').value, 10) || 40)), tpl = tplById($('ex-tpl').value);
  const sec = O.parseSections($('ex-sections').value, n);
  const same = (s, name) => s[3] && s[0].toLocaleLowerCase('tr-TR') === name.toLocaleLowerCase('tr-TR');
  const codeOf = (name) => (tpl.sections.find((s) => same(s, name)) || TEMPLATES.flatMap((t) => t.sections).find((s) => same(s, name)) || [])[3] || '';
  const kz = parseOutcomes($('ex-kazanim').value, n);
  const x = {
    ...(editingExam || {}), sablon: tpl.id, ad: $('ex-ad').value.trim(), tarih: $('ex-tarih').value, n,
    choices: Number($('ex-choices').value), penalty: Number($('ex-penalty').value), scoreType: $('ex-score').value,
    booklet: $('ex-booklet').checked, books: $('ex-booklet').checked && $('ex-books').value === '4' ? 4 : 2,
    keyA: keyClean($('ex-keyA').value), keyB: keyClean($('ex-keyB').value), keyC: keyClean($('ex-keyC').value), keyD: keyClean($('ex-keyD').value),
    sections: sec.sections.map((s) => ({ ...s, code: codeOf(s.name) })), kazanim: kz.list, kazanimText: $('ex-kazanim').value,
    formId: $('ex-formid').value ? Number($('ex-formid').value) : null,
    iptal: parseCancelled($('ex-iptal').value, n, $('ex-booklet').checked ? ($('ex-books').value === '4' ? 4 : 2) : 0).map, iptalText: $('ex-iptal').value, iptalKural: $('ex-iptal-kural').value,
    anket: $('ex-anket').checked, anketSorular: $('ex-anket').checked ? parseQuestions($('ex-anket-sorular').value) : [], olcek: $('ex-olcek').value,
    yazili: parseOpen($('ex-yazili').value).list, testMax: $('ex-testmax').value === '' ? null : Math.max(0, Math.min(100, Number($('ex-testmax').value))),
    alt: parseAlt($('ex-alt').value, n, $('ex-booklet').checked ? ($('ex-books').value === '4' ? 4 : 2) : 0, Number($('ex-choices').value)).map, altText: $('ex-alt').value,
  };
  // kitapçık hazırlayıcıdan gelen soru sırası: A anahtarı değişince diğer anahtarlar da yeniden hesaplanır
  if (x.sira) {
    const old = editingExam || {}, sira = {};
    for (const L of (x.booklet ? (x.books === 4 ? 'BCD' : 'B') : '')) if (x.sira[L] && x.n === old.n) sira[L] = x.sira[L];
    for (const L in sira) if (x.keyA !== old.keyA && x[`key${L}`] === (old[`key${L}`] || '') && x.keyA.length >= x.n) x[`key${L}`] = keyFor(sira[L], x.keyA);
    if (Object.keys(sira).length) x.sira = sira; else delete x.sira;
  }
  return x;
}
const EXAM_FIELDS = ['ad', 'tarih', 'n', 'choices', 'penalty', 'scoreType', 'booklet', 'books', 'keyA', 'keyB', 'keyC', 'keyD', 'sections', 'kazanimText', 'formId', 'iptal', 'iptalKural', 'alt', 'yazili', 'testMax', 'sira'];
$('ex-form').addEventListener('submit', async (e) => {
  e.preventDefault(); showError($('kp-error'), null);
  let x; try { x = examFromForm(); } catch (err) { showError($('kp-error'), err.message); return; }
  if (!x.ad) { showError($('kp-error'), 'Sınav adını yazın.'); return; }
  { const yr = parseOpen($('ex-yazili').value); if (yr.errors.length) { showError($('kp-error'), yr.errors.join(' ')); return; } }
  {
    // hatalı satırlar sessizce atlanıp eksik puanlama yapılmasın: kayıt durur, hata gösterilir
    const nb = bookCount(x), errs = [['Ders dağılımı', O.parseSections($('ex-sections').value, x.n)], ['İptal edilen sorular', parseCancelled($('ex-iptal').value, x.n, nb)], ['Birden çok doğru cevap', parseAlt($('ex-alt').value, x.n, nb, x.choices)]].filter(([, r]) => r.errors.length);
    if (errs.length) { showError($('kp-error'), `Sınav kaydedilmedi. ${errs.map(([ad, r]) => `${ad}: ${r.errors.join(' ')}`).join(' ')}`); return; }
  }
  if (!x.anket) for (const L of (x.booklet ? (x.books === 4 ? 'ABCD' : 'AB') : 'A')) {
    const k = x[`key${L}`], i = Array.from(k).findIndex((c) => c !== '-' && c.charCodeAt(0) - 65 >= x.choices);
    if (i >= 0) { showError($('kp-error'), `Sınav kaydedilmedi. ${x.booklet ? L + ' kitapçığı ' : 'Cevap '}anahtarında ${i + 1}. soru ${k[i]}; sınav ${x.choices} şıklı. Anahtarı ya da şık sayısını düzeltin.`); return; }
  }
  const fx = formOf(x);
  if (fx && x.n > templateInfo(fx).n) { showError($('kp-error'), `"${fx.ad}" formunda ${templateInfo(fx).n} soru var; sınavın soru sayısı bundan fazla olamaz.`); return; }
  if (editingExam && editingExam.id) {
    // form açıkken sınav başka bir sekmede değiştiyse eski form, düzeltilmiş anahtarı geri almasın
    const cur = await DB.get('sinav', editingExam.id);
    if (!cur) { showError($('kp-error'), 'Bu sınav başka bir sekmede silinmiş. Kaydedilmedi.'); return; }
    if (EXAM_FIELDS.some((k) => JSON.stringify(cur[k] ?? null) !== JSON.stringify(editingExam[k] ?? null))) {
      exams = exams.map((y) => (y.id === cur.id ? cur : y)); renderExams();
      showError($('kp-error'), 'Sınav kaydedilmedi: siz formu açtıktan sonra bu sınav başka bir sekmede değiştirilmiş. Listeden "Düzenle"ye yeniden basın; güncel hâli açılır, değişikliğinizi onun üzerinde yapın.'); examSaved = examState(); return;
    }
    editingExam = cur; x = examFromForm(); // salon, yazılı puanı gibi formda olmayan alanlar güncel kayıttan gelir
  }
  const ipChanged = editingExam && (JSON.stringify(editingExam.iptal || {}) !== JSON.stringify(x.iptal || {}) || (editingExam.iptalKural || '') !== x.iptalKural || JSON.stringify(editingExam.alt || {}) !== JSON.stringify(x.alt || {}));
  // anahtar/iptal değişikliği: eski ayar saklanır, neti ya da sırası değişen öğrenciler kaydedilir
  let changeNote = '';
  if (editingExam && editingExam.id && scoringChanged(editingExam, x)) {
    const res = await DB.byExam(editingExam.id);
    if (res.length) {
      const deg = keyChanges(editingExam, x, res, x.scoreType ? await loadParams(x.scoreType).catch(() => null) : null), pick = (e) => ({ keyA: e.keyA, keyB: e.keyB, keyC: e.keyC, keyD: e.keyD, iptal: e.iptal, iptalKural: e.iptalKural, alt: e.alt, penalty: e.penalty });
      x.anahtarGecmis = [...(editingExam.anahtarGecmis || []), { tarih: new Date().toISOString(), ...pick(editingExam) }].slice(-10);
      x.anahtarDegisim = { tarih: new Date().toISOString(), degisen: deg, toplam: res.length };
      changeNote = ` Puanlama değişti: ${res.length} kâğıttan ${deg.length} öğrencinin neti ya da sırası değişti${deg.some((c) => c.eskiPuan != null || c.yeniPuan != null) ? ' (puan değişiklikleri dahil)' : ''} (Sonuçlar sekmesinde liste var).`;
    }
  }
  const keyNote = x.anket ? '' : Array.from(x.booklet ? (x.books === 4 ? 'ABCD' : 'AB') : 'A').map((L) => [L, x[`key${L}`] ? keyProblem(x[`key${L}`], x.n, x.choices) : 'henüz girilmedi.']).filter(([, p]) => p).map(([L, p]) => ` ${x.booklet ? `${L} kitapçığı anahtarı` : 'Cevap anahtarı'}: ${p}`).join('');
  const kodlar = [...new Set([...(x.eskiKod || []), ...(editingExam ? [kodOf(editingExam)] : []), ...basilanKod])].filter((k) => k !== kodOf(x));
  if (kodlar.length) x.eskiKod = kodlar; else delete x.eskiKod;
  try { const id = await DB.put('sinav', x), nRes = ipChanged ? (await DB.byExam(id)).length : 0; status(`"${x.ad}" kaydedildi.${nRes ? ` İptal değişikliğine göre ${nRes} sonuç yeniden hesaplandı.` : ''}${changeNote}${keyNote}`); editingExam = { ...x, id }; examSaved = examState(); await loadAll(); $('ex-form-title').textContent = `Sınavı düzenle: ${x.ad}`; } catch (err) { fail(err); }
});
$('ex-form-pdf').addEventListener('click', async () => {
  const x = examFromForm(), b = $('ex-form-pdf'); b.disabled = true;
  try { downloadBlob(await formPdf(x.n, x.choices, x.ad, { booklet: bookletOpt(x) }), `cevap-kagidi-${fileSafe(x.ad)}.pdf`); } catch (err) { fail(err); }
  b.disabled = false;
});
$('ex-student-pdf').addEventListener('click', async () => {
  const x = examFromForm(), sinif = $('ex-form-sinif').value, b = $('ex-student-pdf');
  const list = inClass(students, sinif).sort((a, b2) => collator.compare(a.sinif || '', b2.sinif || '') || collator.compare(a.ad, b2.ad));
  if (!list.length) { showError($('kp-error'), 'Öğrenci listesi boş. Önce Öğrenciler sekmesinden öğrenci ekleyin.'); return; }
  b.disabled = true;
  try {
    const code = kodOf(x); basilanKod.add(code);
    const pdf = await studentFormsPdf(x.n, x.choices, x.ad, list.map((s) => ({ name: s.ad, no: s.no, cls: s.sinif, qr: O.qrText({ exam: code, no: s.no }) })), { booklet: bookletOpt(x) }, (i, n) => status(`Formlar hazırlanıyor: ${i} / ${n}`));
    downloadBlob(pdf, `kisiye-ozel-formlar-${fileSafe(x.ad)}${sinif ? '-' + fileSafe(sinif) : ''}.pdf`); status(`${list.length} öğrenciye özel form hazırlandı.`);
  } catch (err) { fail(err); }
  b.disabled = false;
});

/* ---------- okuma ---------- */
let session = [], seq = 0, turSeq = 0, busy = false, studentsRev = 0;
/** Süren okuma: { dur } (durdurma istendi mi), sıradaki dosya grupları ve bu oturumdan önce okunup kontrol bekleyen kâğıt sayısı. */
let okuma = null, dosyaSira = [], okunmayan = [], eskiBekleyen = 0; // okunmayan: sıradayken okunamadan düşen dosyalar
const DURDU = new Error('Okuma durduruldu.');
/** Okuma başlar ya da biter: Durdur düğmesi görünür, aynı anda ikinci tarama başlatılamaz. */
function setBusy(on) {
  busy = on; okuma = on ? { dur: false } : null;
  $('rd-stop').hidden = !on; $('rd-stop').disabled = false; $('rd-stop').textContent = 'Durdur';
  $('rd-bridge').disabled = on; $('rd-camera').disabled = on && !cam;
}
$('rd-stop').addEventListener('click', () => {
  if (!okuma) return;
  okuma.dur = true; okunmayan.push(...dosyaSira); dosyaSira = []; $('rd-stop').disabled = true; $('rd-stop').textContent = 'Durduruluyor…';
});
// okuma sürerken ya da kayda geçmemiş kâğıtlar (numara çakışması) varken sayfa kapanırsa uyar (bu kâğıtlar yalnızca bellekte)
window.addEventListener('beforeunload', (e) => {
  if (busy || session.some((x) => x.ok && x.resultId == null && !(examOf(x) && examOf(x).anket))) { e.preventDefault(); e.returnValue = ''; }
});
const curExam = () => exams.find((x) => String(x.id) === $('rd-exam').value) || null;
/** Kâğıdın okunduğu sınav. Okuma sırasında ya da sonrasında sınav seçimi değişse de kâğıt kendi sınavına kaydedilir. */
const examOf = (s) => exams.find((x) => x.id === s.examId) || null;
/** Okunan kâğıtları listeden çıkarır (sınavı silinen ya da verisi değiştirilen kâğıtlar yeniden kaydedilmesin). */
function dropSession(test = () => true) {
  for (const s of session) if (test(s) && s.img) URL.revokeObjectURL(s.img);
  session = session.filter((s) => !test(s)); rvHist = rvHist.filter((h) => session.includes(h.s)); $('rd-review-panel').hidden = true;
}
/** Bir sonuç kaydına bağlı okunan kâğıtlar. */
const sessionOf = (id, except) => session.filter((t) => t !== except && !t.silindi && t.resultId != null && t.resultId === id);
const flagsOf = (s) => (s.ok ? s.answers.filter((a) => a.st === 'supheli' || a.st === 'cift').length : 0);
/**
 * Okunan sayfayı sınava kaydeder. Aynı kâğıt yeniden okunursa kayıt güncellenir; aynı numara başka bir kâğıtta
 * kayıtlıysa (cevaplar belirgin biçimde farklı) üzerine yazılmaz, kâğıt "numara çakışması" olarak bekletilir.
 * force: kayıtlı sonucun yerine bu kâğıt yazılır. Döner: kaydedildiyse true.
 */
/**
 * Okunan numarayı öğrenci listesindeki numaraya oturtur: boşluklar atılır; birebir eşleşme yoksa baştaki sıfırlar
 * yok sayılarak tek bir öğrenciyle eşleşiyorsa onun numarası kullanılır (Excel listede baştaki sıfırı siler,
 * öğrenci numarayı sağa ya da sola yaslı kodlayabilir).
 */
function eslesenNo(no) {
  // yalnızca baştaki ve sondaki boşluklar atılır; ortadaki boş hane okunamamış rakamdır ('?'), birleştirilip başka
  // bir öğrencinin numarasına dönüştürülmez (1005'in "1  5" okunması 15'e yazılmasın)
  return matchNo(String(no || '').trim().replace(/\s/g, '?'), students);
}
// Kayıtlar sırayla yazılır: kontrol kuyruğunda art arda hızlı verilen iki karardan öncekinin (görüntü küçültmeyi
// beklerken geciken) kaydı sonrakinin üzerine yazıp kararı geri almasın.
let kayitSirasi = Promise.resolve();
function saveSheet(s, force = false) {
  const is = kayitSirasi.then(() => saveSheetNow(s, force));
  kayitSirasi = is.catch(() => {}); // hata çağırana gider, sıradaki kaydı durdurmaz
  return is;
}
/** Kaydın kâğıttan okunduğu gibi duran cevapları (kuyrukta verilen kararlardan önceki hâli). */
const ilkOkunan = (r) => r.okunan || r.answers;
const benzerCevap = (eski, ans) => ans.replace(/ /g, '').length >= 10 && sameSheet(eski, ans) >= 0.98;
/**
 * Görüntüsü farklı iki okuma kesin olarak aynı kâğıt mı: cevaplar neredeyse aynı ve en az üç yanlış işaret ortak.
 * Tam puana yakın iki öğrencinin kâğıtları da birbirinin aynıdır; onlar kullanıcıya sorulur.
 */
function ayniKagit(ex, r, ans) {
  const eski = ilkOkunan(r); if (!benzerCevap(eski, ans)) return false;
  const key = keyOf(ex, r) || ''; let ortak = 0;
  for (let i = 0; i < key.length; i++) if (key[i] !== '-' && ans[i] && ans[i] !== ' ' && ans[i] !== key[i] && ans[i] === eski[i]) ortak++;
  return ortak >= 3;
}
/**
 * Yeni okunan kâğıdın daha önceki kaydı. "Düzelt" ile numarası ya da kitapçığı değiştirilmiş kâğıt da bulunur:
 * kayıtta kâğıttan okunan ilk numara (okunanNo) ve görüntünün parmak izi (iz) durur.
 */
function oncekiKayit(ex, s, list, ans) {
  const turda = (r) => s.tur && sessionOf(r.id, s).some((t) => t.tur === s.tur), ayniNo = list.find((r) => r.no === s.no);
  const izli = list.filter((r) => r.iz && r.iz === s.iz && !turda(r)), r = izli.find((x) => x.no === s.no) || izli[0];
  // numarası o zaman okunamamış, şimdi okunmuş kâğıt başka öğrencinin sonucunun yerine geçmez
  if (r && !(r.eslesmedi && ayniNo && ayniNo !== r)) return { r, iz: true };
  if (!s.no || /\?/.test(s.no) || ayniNo && ayniKagit(ex, ayniNo, ans)) return null;
  const d = list.find((x) => x.okunanNo === s.no && x.no !== s.no && !x.eslesmedi && !turda(x) && benzerCevap(ilkOkunan(x), ans));
  return d ? { r: d, sor: !ayniKagit(ex, d, ans) } : null;
}
async function saveSheetNow(s, force) {
  const ex = examOf(s); if (s.ok && s.no) s.no = eslesenNo(s.no);
  if (!ex || !s.ok) return true;
  const list = await DB.byExamLight(ex.id), tam = (x) => (x ? DB.get('sonuc', x.id) : null); let ans = ansToStr(s.answers); // liste görüntüsüzdür; yazılacak kaydın tamamı ayrıca alınır
  // sonucu silinen (ya da yerine başka kâğıt yazılan) kâğıt, sonradan verilen bir kararla yeniden kaydedilmez
  if (s.silindi) return true;
  const mine = s.resultId != null ? await tam(list.find((r) => r.id === s.resultId)) : null;
  if (s.resultId != null && !mine) { s.silindi = true; return true; }
  // sonuç bu arada "Düzelt" ile ya da başka sekmede değiştiyse kâğıttaki eski numara ve kitapçık onu geri almaz
  if (mine && s.kayit) {
    if (mine.no !== s.kayit.no && (s.no || '') === s.kayit.sNo) { s.no = mine.no; s.conflict = null; }
    if ((mine.booklet || '') !== s.kayit.booklet && (s.booklet || '') === s.kayit.sBk) s.booklet = mine.booklet || '';
  }
  // ilk kayıtta kâğıdın önceki okuması aranır: elle yapılan düzeltme yeniden okutmayla geri alınmasın
  const once = !mine && !force && !s.anon && !s.bakildi ? oncekiKayit(ex, s, list, ans) : null; s.bakildi = true;
  if (once && once.sor) { s.conflict = { no: s.no, duzeltilen: once.r.no, kaynak: once.r.kaynak || '' }; return false; }
  if (once && !once.r.eslesmedi && once.r.no !== s.no) { s.no = once.r.no; s.korundu = true; }
  // numarası okunamayan kâğıt kaybolmasın: "?" ile başlayan geçici numarayla eşleşmemiş olarak saklanır; öğrenci
  // seçilince gerçek numaraya taşınır (sayfa kapansa da Sonuçlar sekmesinde "Düzelt" ile eşlenebilir)
  const eslesmedi = !s.no || /\?/.test(s.no);
  // numarasız kâğıtlar hiçbir zaman kendiliğinden birleştirilmez: tam puan alan iki öğrencinin kâğıdı birebir aynıdır ve
  // numara okunamadığında cevaplardan ayırt edilemez. Aynı görünen numarasız kayıt varsa yalnızca "olası tekrar" diye
  // işaretlenir; kullanıcı Düzelt ile öğrenciye atar ya da fazlasını siler. (Eşleşmeyen kâğıt sıralamaya girmez.)
  const benzer = eslesmedi && !mine && !once ? list.find((r) => r.eslesmedi && ayniEslesmemis(r.no, r.answers, s.no, ans)) : null;
  if (benzer) s.olasiTekrar = true;
  const noKayit = !eslesmedi ? s.no : mine && mine.eslesmedi ? mine.no : `?${String(s.no || '').trim()}#${Date.now().toString(36)}${s.id}`;
  const other = await tam(once ? once.r : eslesmedi ? null : list.find((r) => r.no === s.no && (!mine || r.id !== mine.id)));
  // aynı numarada kayıtlı kâğıt: yalnızca çok açıkça aynı kâğıtsa (aynı görüntü ya da ortak yanlışlar) yeniden okuma sayılıp
  // üzerine yazılır; değilse numara çakışması olarak kullanıcıya sorulur (benzer cevaplı iki öğrenci birbirini silmesin)
  // aynı okumada (aynı dosya ya da aynı tarama) iki ayrı sayfa aynı numarayı taşıyorsa cevaplar birebir aynı olsa da sorulur:
  // tam puan alan iki öğrenciden biri ötekini silmesin
  const ayniTur = other && s.tur && sessionOf(other.id, s).some((t) => t.tur === s.tur);
  // örnek kurumun hazır sonucu gerçek bir kâğıda ait değildir: örnek kâğıt okutulunca sorulmadan yerine geçer
  const hazirOrnek = other && ex.ornek && other.ornek && other.kaynak === 'örnek';
  const yenidenOkuma = hazirOrnek || once || other && !ayniTur && ayniKagit(ex, other, ans);
  if (other && !force && (mine || !yenidenOkuma)) {
    if (mine) { s.no = mine.eslesmedi ? mine.no.slice(1).split('#')[0] : mine.no; return false; } // kayıtlı kâğıdın öğrencisi, sonucu olan birine çevrilemez
    s.conflict = { no: s.no, kaynak: other.kaynak || '' }; return false;
  }
  s.conflict = null;
  s.over = other ? { ...other } : null; // geri almada silinen ya da üzerine yazılan sonuç yerine konur
  s.overSheets = other ? sessionOf(other.id, s) : []; for (const t of s.overSheets) t.silindi = true;
  if (s.over) (s.overs ||= []).push({ rec: s.over, sheets: s.overSheets }); // "Son okumayı sil" için
  let base = mine;
  if (other) { if (mine) await DB.del('sonuc', other.id); else base = other; if (!mine) { s.dup = !force && !hazirOrnek; s.replaced = force; } }
  // aynı kâğıdın yeniden okunmasında kuyrukta verilen kararlar (o soru yine aynı okunduysa) ve elle verilen kitapçık kalır
  if (other && !mine && !force) {
    const eski = ilkOkunan(other);
    for (const [q, pick] of other.elle || []) if (s.answers[q] && ans[q] === eski[q]) { Object.assign(s.answers[q], { pick, st: 'elle' }); s.korundu = true; }
    ans = ansToStr(s.answers);
  }
  if (base && base !== mine && !force && base.booklet && base.booklet !== s.booklet && (s.booklet || '') === base.okunanBk) { s.booklet = base.booklet; s.korundu = true; }
  // başka bir kâğıdın yerine yazılırken o kâğıda verilmiş onaylar taşınmaz
  if (base && base !== mine && !(once && once.iz)) { const { kitapcikOnay, sinavOnay, sahipSilindi, duzeltme, ...rest } = base; base = rest; }
  const rec = { ...(base || {}), sinavId: ex.id, no: noKayit, eslesmedi, booklet: (bookCount(ex) === 4 ? /^[A-D]$/ : /^[AB]$/).test(s.booklet || '') ? s.booklet : '', answers: ans, kontrol: flagsOf(s), kontrolCift: s.answers.filter((a) => a.st === 'cift').length, dogrulanmadi: s.dogrulanmadi || 0, olasiTekrar: (benzer ? true : eslesmedi && mine && mine.olasiTekrar) || undefined, sinavUyari: s.sinavUyari || undefined, kaynak: s.label, tarih: new Date().toISOString(),
    iz: s.iz, okunan: s.okunan, okunanNo: s.okNo, okunanBk: s.okBk, elle: s.answers.flatMap((a, q) => (a.st === 'elle' ? [[q, a.pick]] : [])) };
  if (s.korundu && other && other.duzeltme) rec.duzeltme = other.duzeltme;
  // itiraz için kâğıt görüntüsü (isteğe bağlı, yalnızca bu bilgisayarda; yedeğe girmez)
  if ($('rd-keep').checked && s.img) { try { if (!(mine && mine.gorsel)) rec.gorsel = s.kucuk || await shrinkImage(s.img); rec.gorselGeo = sheetGeo(s); } catch { /* görüntü saklanamazsa okuma sürer */ } } else if (!mine) { delete rec.gorsel; delete rec.gorselGeo; }
  s.resultId = await DB.put('sonuc', rec); s.kucuk = null;
  s.kayit = { no: noKayit, sNo: s.no || '', booklet: rec.booklet, sBk: s.booklet || '' };
  resultsSoon();
  return true;
}
/** Kayıt sürerken Sonuçlar sekmesi açılırsa liste eski kalmasın; açık döküm, düzeltme ya da bağlantı kutusu kapatılmaz. */
let resTimer = 0;
function resultsSoon() {
  clearTimeout(resTimer);
  resTimer = setTimeout(() => { if (!$('p-sonuc').hidden && $('rs-links-box').hidden && !document.querySelector('#rs-rows .kp-pin')) renderResults().catch(fail); }, 80);
}
/** Kanvası ya da resim dosyasını sınavın formuna göre okur (kaydetmez). Sayfalar aynı anda okunabilir. */
const okuSayfa = (kaynak, ex) => readSheet(kaynak, { sablon: formOf(ex), ayar: ex ? { n: ex.n, choices: ex.choices, books: bookCount(ex) } : null, enBuyuk: ex && $('rd-keep').checked ? SHRINK_W : 0 });
/** Sayfayı okur ve kaydeder. kaynak: kanvas ya da resim. examId: okumanın başladığı sınav (verilmezse seçili sınav), tur: aynı yığının sayfalarını birbirine bağlayan sıra. */
async function addCanvas(kaynak, label, examId, tur = null) {
  const ex = examId == null ? curExam() : exams.find((x) => x.id === examId) || null;
  return addSheet(await okuSayfa(kaynak, ex), label, ex, tur);
}
/** Okunmuş sayfayı listeye ekler ve kaydeder. Yığında taranma sırasıyla, birer birer çağrılır. */
async function addSheet(okunan, label, ex, tur) {
  if (ex) ex = exams.find((x) => x.id === ex.id) || null; // okunurken sınav silinmiş ya da düzenlenmiş olabilir
  const fx = formOf(ex), s = Object.assign(okunan, { id: ++seq, label });
  if (fx) {
    // yayınevi formu: sınavın soru sayısına kırp (formda fazladan soru olabilir)
    if (s.ok && s.n > ex.n) { s.answers = s.answers.slice(0, ex.n); s.geo = s.geo.slice(0, ex.n); s.n = ex.n; }
    else if (s.ok && s.n < ex.n) { s.sinavUyari = 'soru'; s.warn = [`Form şablonunda ${s.n} soru var; sınav ${ex.n} soruluk. Eksik sorular boş sayılır.`, s.warn].filter(Boolean).join(' '); }
  } else if (s.ok && ex && s.n !== ex.n) { s.sinavUyari = 'soru'; s.warn = `Kâğıt ${s.n} soruluk; sınav ${ex.n} soruluk.`; }
  s.examId = ex ? ex.id : null; s.tur = tur;
  // kişiye özel formda karekod esastır: öğrenci numarası yuvarlaklardan değil karekoddan alınır
  if (s.ok && s.qr) {
    if (s.qr.no && s.qr.no !== s.no) { s.noRead = s.no; s.no = s.qr.no; s.qrFix = true; }
    if (s.qr.booklet && !s.booklet) s.booklet = s.qr.booklet;
    if (ex && s.qr.exam && !kodUyar(ex, s.qr.exam)) { s.sinavUyari = 'baska'; s.warn = ['Bu form başka bir sınav için basılmış; sınav seçimini kontrol edin.', s.warn].filter(Boolean).join(' '); }
  }
  if (s.ok && s.no) s.no = matchNo(s.qr && s.qr.no || ex && ex.anket ? s.no : kisaNo(s.no, s.noUzun, students), students);
  if (s.ok) s.okunan = ansToStr(s.answers);
  s.okNo = s.no || ''; s.okBk = s.booklet || ''; // düzeltmeden önce kâğıttan okunanlar
  // yeniden okunan aynı kâğıt ve örnek kurumun hazır kâğıtları deneme hakkından düşmez; hak bitince yalnız yeni kâğıt durur
  const ornekKagit = ex && ex.ornek && students.some((x) => x.ornek && x.no === s.no);
  if (s.ok && E.remaining() < 1 && !ornekKagit && !await okunmustu(s, ex)) { URL.revokeObjectURL(s.img); throw new HakBitti(); }
  // anket: kâğıt anonimdir, numara okunmaz; sırayla K0001, K0002… verilir
  if (s.ok && ex && ex.anket && s.resultId == null) { s.no = nextAnonNo(await DB.byExamLight(ex.id)); s.anon = true; }
  session.push(s);
  if (s.ok) await saveSheet(s);
  if (s.ok && !s.dup && !ornekKagit) E.countSheets(1, s.iz);
  if (busy) sonraCiz.iste(); else renderRead(); // yığında liste seyrek çizilir
  return s;
}
/** Deneme hakkı bittikten sonra gelen yeni kâğıt. */
class HakBitti extends Error { constructor() { super(E.limitMessage()); } }
/** Kâğıt daha önce okunmuş mu: aynı görüntü ya da sınavdaki kaydıyla kesin olarak aynı kâğıt. Kuşkulu benzerlik sayılmaz. */
async function okunmustu(s, ex) {
  if (E.sheetSeen(s.iz)) return true;
  if (!ex || ex.anket) return false;
  const list = await DB.byExamLight(ex.id), ans = ansToStr(s.answers), once = oncekiKayit(ex, s, list, ans), ayni = list.find((r) => r.no === s.no);
  return !!(once && !once.sor || ayni && ayniKagit(ex, ayni, ans));
}
/** Hak bitti ve bu sınavda yeniden okutulabilecek kâğıt da yok mu? */
async function hakYok(ex) {
  await E.licenseReady().catch(() => null);
  return E.remaining() < 1 && !E.anySeen() && !(ex && (ex.ornek || (await DB.byExamLight(ex.id)).length));
}
/** Okumaya başlanamayacaksa nedenini gösterir ve true döner. */
async function limitReached(ex = curExam()) {
  if (!await hakYok(ex)) return false;
  showError($('kp-error'), E.limitMessage()); return true;
}
const errText = (err) => (/[çğıöşüÇĞİÖŞÜ]/.test((err && err.message) || '') ? err.message : friendlyError(err));
/** Kalan süre metni. pay: 0–1 arası bitmiş bölüm. */
function kalanSure(t0, pay) {
  const gecen = (Date.now() - t0) / 1000; if (gecen < 4 || pay < 0.03) return '';
  const sn = gecen * (1 - pay) / pay;
  return sn < 50 ? ' · 1 dakikadan az kaldı' : ` · yaklaşık ${Math.round(sn / 60) || 1} dk kaldı`;
}
/** Ekrandaki hatayı silmeden yenisini yanına yazar. */
const ekHata = (m) => { const b = $('kp-error'); showError(b, [b.textContent, m].filter(Boolean).join(' ')); };
/** sirali: sıradan gelen dosyalar; önceki okumanın bildirimi ve hatası silinmez, sonuna eklenir. */
async function readFiles(files, ex = curExam(), sirali = false) {
  if (!files.length) return;
  if (!ex) { showError($('kp-error'), 'Önce okunacak sınavı seçin (Sınavlar sekmesinden ekleyebilirsiniz).'); return; }
  // okuma sürerken bırakılan dosyalar kaybolmaz: bırakıldıkları andaki sınavla sıraya girer
  const sirada = () => { if (busy) { dosyaSira.push({ files, ex }); status(`${files.length} dosya sıraya alındı; süren okuma bitince "${ex.ad}" sınavına okunacak.`); } return busy; };
  if (sirada() || await limitReached(ex) || sirada()) return;
  const onceki = sirali && $('kp-status').textContent ? `${$('kp-status').textContent} ` : '';
  // okuma sürerken sınav seçimi değişirse kâğıtlar yine başlanan sınava yazılır
  setBusy(true); if (!sirali) showError($('kp-error'), null); status(''); const first = session.length, tur = ++turSeq, t0 = Date.now(); let n = 0, durdu = '', kesik = files.length, hakBitti = false;
  const biten = files.map(() => 0); // dosya başına kaydedilen sayfa
  setProgress($('rd-progress'), 0, 'Okuma başlıyor…');
  try {
    const { hatalar, acilan } = await readBatch(files, {
      oku: (kaynak) => okuSayfa(kaynak, ex), dur: () => okuma.dur || hakBitti,
      kaydet: async (s, label, { i, sayfa, toplam }) => {
        if (okuma.dur) { kesik = Math.min(kesik, i); URL.revokeObjectURL(s.img); throw DURDU; }
        if (hakBitti) { URL.revokeObjectURL(s.img); throw new HakBitti(); } // sıra bozulmasın: durulan kâğıttan sonrakiler de okunmaz
        const pay = (i + (sayfa - 1) / toplam) / files.length;
        setProgress($('rd-progress'), pay * 100, `${label} okunuyor · ${files.length > 1 ? `${i + 1}/${files.length} dosya` : `${sayfa}/${toplam} sayfa`}${kalanSure(t0, pay)}`);
        try { await addSheet(s, label, ex, tur); } catch (err) { if (err instanceof HakBitti) { hakBitti = true; kesik = Math.min(kesik, i); } throw err; }
        n++; biten[i]++;
      },
    });
    const bad = [...new Set(hatalar.filter((err) => err !== DURDU).map(errText))];
    kesik = Math.min(kesik, acilan);
    if (kesik < files.length && okuma.dur) { const kalan = files.length - kesik - 1; durdu = `Okuma durduruldu; "${files[kesik].name}"${kalan ? ` ve ardındaki ${kalan} dosya` : ' dosyasının kalanı'} okunmadı. `; }
    else if (kesik < files.length) { // deneme hakkı bitti
      if (!bad.includes(E.limitMessage())) bad.push(E.limitMessage());
      if (biten[kesik]) bad.push(`"${files[kesik].name}" dosyasının ilk ${biten[kesik]} sayfası okundu, kalanı okunmadı.`);
      const kalan = files.slice(biten[kesik] ? kesik + 1 : kesik); if (kalan.length) okunmayan.push({ files: kalan, ex });
    }
    const saved = session.slice(first).filter((s) => s.resultId != null).length;
    status(onceki + durdu + (saved === n ? `${n} sayfa okundu ve "${ex.ad}" sınavına kaydedildi.` : `${n} sayfa okundu; ${saved} kâğıt "${ex.ad}" sınavına kaydedildi, ${n - saved} sayfa kaydedilmedi (listede nedeni yazıyor).`));
    if (bad.length) ekHata(bad.join(' '));
  } catch (err) { fail(err); }
  setProgress($('rd-progress'), null); okumaBitti();
}
/** Okuma bitince: düğmeler açılır, sayılar yenilenir, sırada dosya varsa onlar okunur. */
function okumaBitti() {
  setBusy(false); sonraCiz.iptal(); renderRead(); refreshCounts().catch(fail);
  siradaki().catch(fail);
}
/** Sıradaki dosyaları okutur; deneme hakkı biten, durdurulan ya da sınavı silinen dosyaların adı yazılır, sessizce düşmez. */
async function siradaki() {
  while (dosyaSira.length && !exams.some((e) => e.id === dosyaSira[0].ex.id)) okunmayan.push(dosyaSira.shift());
  if (dosyaSira.length) {
    const kalan = []; for (const x of dosyaSira) (await hakYok(x.ex) ? okunmayan : kalan).push(x);
    if (kalan.length < dosyaSira.length && !$('kp-error').textContent) ekHata(E.limitMessage());
    dosyaSira = kalan;
    const x = dosyaSira.shift(); if (x) { readFiles(x.files, x.ex, true).catch(fail); return; }
  }
  if (!okunmayan.length) return;
  const ad = okunmayan.flatMap((x) => x.files.map((f) => `${f.name} ("${x.ex.ad}")`)); okunmayan = [];
  ekHata(`Okunmayan ${ad.length} dosya: ${ad.slice(0, 6).join(', ')}${ad.length > 6 ? ` ve ${ad.length - 6} dosya daha` : ''}. Bu dosyaları yeniden bırakın.`);
}
/** Sınavların sonuç sayısı ve önceki açılışlardan kalan, hâlâ kontrol bekleyen kâğıtlar. */
async function refreshCounts() {
  const list = await DB.all('sonuc'), bagli = new Set(session.map((s) => s.resultId)), var_ = new Set(exams.map((x) => x.id));
  resultCounts = new Map(); for (const r of list) resultCounts.set(r.sinavId, (resultCounts.get(r.sinavId) || 0) + 1);
  eskiBekleyen = list.filter((r) => var_.has(r.sinavId) && !bagli.has(r.id) && (r.kontrol > 0 || r.eslesmedi)).length;
  renderExams(); renderOld();
}
function renderOld() {
  $('rd-old').hidden = !eskiBekleyen;
  $('rd-old-text').textContent = `Önceki okumalardan ${eskiBekleyen} kâğıt hâlâ kontrol bekliyor. Bu kâğıtlar Sonuçlar sekmesinde işaretlidir; "Düzelt" ile tamamlayabilir ya da yeniden tarayabilirsiniz.`;
}
/** Geri alınabilecek son okumanın (dosya ya da tarama) kâğıtları. */
function lastTur() {
  const t = Math.max(0, ...session.map((s) => s.tur || 0));
  return t ? session.filter((s) => s.tur === t) : [];
}
/** Son okumayı geri alır: kaydettiği sonuçlar silinir, yerine yazdığı eski sonuçlar geri konur. */
async function undoTur() {
  const list = lastTur(); if (busy || !list.length) return false;
  for (const s of list.slice().reverse()) {
    if (s.silindi || s.resultId == null) continue;
    await DB.del('sonuc', s.resultId);
    for (const o of (s.overs || []).slice().reverse()) { await DB.put('sonuc', o.rec); for (const t of o.sheets) t.silindi = false; }
  }
  const tur = list[0].tur; dropSession((s) => s.tur === tur); await loadAll();
  status(`Son okuma silindi: ${list.length} sayfa listeden, sonuçları sınavdan çıkarıldı.`);
  return true;
}
$('rd-undo').addEventListener('click', () => { if (armed($('rd-undo'), `${lastTur().length} sayfa ve sonuçları silinsin mi? Evet`)) undoTur().catch(fail); });
$('rd-done').addEventListener('click', () => { const s = session[session.length - 1]; if (s && s.examId != null) $('rs-exam').value = String(s.examId); selectTab($('tab-sonuc'), true); });
$('rd-old-go').addEventListener('click', () => selectTab($('tab-sonuc'), true));
$('rd-new-exam').addEventListener('click', () => selectTab($('tab-sinav'), true));
$('rd-only').addEventListener('change', renderRead);
/** Son okumadaki kâğıtların çoğu seçili sınava uymuyorsa yanlış sınav seçilmiştir: uyarır, uyan sınavı önerir. */
function renderWrongExam() {
  const box = $('rd-wrong'), list = lastTur().filter((s) => s.ok && !s.silindi), bad = list.filter((s) => s.sinavUyari), ex = list[0] && examOf(list[0]);
  box.hidden = !ex || bad.length < 3 || bad.length * 2 < list.length; if (box.hidden) return;
  const s = bad[0], fit = exams.filter((x) => x.id !== ex.id && !x.formId && (s.qr && s.qr.exam ? kodUyar(x, s.qr.exam) : x.n === s.n && x.choices === s.choices));
  $('rd-wrong-text').textContent = `Son okumadaki ${list.length} kâğıdın ${bad.length === list.length ? 'tamamı' : `${bad.length} tanesi`} "${ex.ad}" sınavına uymuyor (${s.sinavUyari === 'baska' ? 'form başka bir sınav için basılmış' : `kâğıt ${s.n}, sınav ${ex.n} soruluk`}). Yanlış sınav seçilmiş olabilir.${fit.length ? '' : ' Bu okumayı silip doğru sınavı seçin ve kâğıtları yeniden okutun.'}`;
  const bt = $('rd-wrong-acts'), key = `${fit.map((x) => x.id)}|${busy}`; if (bt.dataset.key === key) return;
  bt.dataset.key = key; bt.textContent = '';
  for (const x of fit.slice(0, 3)) {
    const b = el('button', `Bu okumayı sil, "${x.ad}" sınavını seç`, 'ba-btn'); b.type = 'button'; b.disabled = busy;
    b.addEventListener('click', async () => {
      if (!armed(b, 'Bu okumanın sonuçları silinsin mi? Evet')) return;
      try { if (await undoTur()) { $('rd-exam').value = String(x.id); renderRead(); status(`"${x.ad}" seçildi. Aynı dosyaları yeniden bırakın.`); } } catch (err) { fail(err); }
    });
    bt.append(b);
  }
}
let adSirali = [], adKaynak = null;
/** Ada göre sıralı öğrenciler; liste değişmedikçe yeniden sıralanmaz. */
function sortedStudents() {
  if (adKaynak !== students) { adKaynak = students; adSirali = students.slice().sort((a, b) => collator.compare(a.ad, b.ad)); }
  return adSirali;
}
const sonraCiz = seyrekCiz(() => renderRead());
function renderRead() {
  const tb = $('rd-rows'), byNo = new Map(students.map((s) => [s.no, s])), kuyruk = new Set(queue().map((x) => x.id)), only = $('rd-only').checked;
  let ok = 0, fl = 0, unk = 0, cf = 0, dikkat = 0;
  session.forEach((s, i) => {
    const st = s.ok && !s.conflict ? byNo.get(s.no) : null, ex = examOf(s);
    if (s.ok && !s.silindi && !s.anon && (s.conflict || !st)) { if (s.conflict) cf++; else unk++; }
    const f = s.silindi ? 0 : flagsOf(s); if (s.ok) ok++; if (f) fl++;
    const kq = O.qualityNote(s.kalite), numarasiz = !s.no || /\?/.test(s.no), bkYok = s.ok && !s.silindi && bookletMissing(s, ex), q = kuyruk.has(s.id);
    const bak = !s.silindi && !!(!s.ok || s.conflict || f || s.warn || s.resultId == null || numarasiz || kq || bkYok || (!s.anon && !st)); if (bak) dikkat++;
    // değişmeyen satır yeniden kurulmaz: yüzlerce kâğıtta okuma yavaşlamaz, açık öğrenci listesi kapanmaz
    const key = JSON.stringify([i, s.no, s.conflict, s.silindi, s.booklet, s.resultId, f, s.dup, s.korundu, s.replaced, s.olasiTekrar, s.qrFix, s.warn, st ? [st.ad, st.sinif] : studentsRev, ex && [ex.id, ex.ad, String(ex.id) !== $('rd-exam').value], bkYok, q]);
    if (s.row && s.rowKey === key) { s.row.hidden = only && !bak; if (tb.children[i] !== s.row) tb.insertBefore(s.row, tb.children[i] || null); return; }
    const nm = el('td');
    if (s.name) { const im = el('img'); im.src = s.name; im.alt = 'Kâğıttaki ad soyad'; nm.append(im); }
    const who = el('td');
    if (s.silindi) who.textContent = '–';
    else if (s.ok && !s.anon && (s.conflict || !st)) {
      const sel = el('select'); sel.setAttribute('aria-label', `${i + 1}. kâğıdın öğrencisi`);
      sel.add(new Option(s.conflict ? (s.conflict.duzeltilen ? 'Öğrenciyi seçin' : `${s.conflict.no} numarasının başka kâğıdı var, seçin`) : s.no ? `${s.no} kayıtlı değil, seçin` : 'Numara okunamadı, seçin', ''));
      if (s.conflict) sel.add(new Option(s.conflict.duzeltilen ? `Ayrı kâğıt: ${s.conflict.no} numarasına yaz` : `Kayıtlı sonucu sil, bu kâğıdı ${s.conflict.no} numarasına yaz`, '__force'));
      gecDoldur(sel, () => { for (const x of sortedStudents()) sel.add(new Option(`${x.ad} (${x.no}${x.sinif ? ', ' + x.sinif : ''})`, x.no)); }, unk + cf <= 20);
      sel.addEventListener('change', async () => {
        if (!sel.value) return;
        showError($('kp-error'), null);
        const force = sel.value === '__force';
        if (!force) s.no = sel.value;
        if (!(await saveSheet(s, force))) showError($('kp-error'), `${sel.value} numaralı öğrencinin bu sınavda başka bir kâğıdı kayıtlı. Doğru öğrenciyi seçin ya da Sonuçlar sekmesinden kayıtlı sonucu düzeltin.`);
        renderRead();
      });
      who.append(sel);
    } else who.textContent = st ? `${st.ad}${st.sinif ? ' · ' + st.sinif : ''}` : s.anon ? `anonim · ${s.no}` : '–';
    const okText = s.resultId == null ? 'Kaydedilmedi: öğrenciyi seçin' : s.olasiTekrar ? 'Numarasız kaydedildi; daha önce okunan numarasız bir kâğıtla aynı görünüyor (iki kez okunmuş olabilir)' : numarasiz ? 'Numarasız saklandı: öğrenciyi seçin' : s.replaced ? 'Eski sonucun yerine yazıldı' : s.dup ? (s.korundu ? 'Tekrar okundu; elle yapılan düzeltme korundu' : 'Tekrar okundu, güncellendi') : s.qrFix ? `Numara karekoddan alındı (yuvarlaklarda ${s.noRead || 'boş'})` : 'Kaydedildi';
    const text = !s.ok ? `Okunamadı: ${s.error || 'sayfa tanınamadı'}` : s.silindi ? 'Bu kâğıdın sonucu silindi ya da yerine başka kâğıt yazıldı' : s.conflict && s.conflict.duzeltilen ? `Kaydedilmedi: ${duzeltilenMetni(s)}` : s.conflict ? `Numara çakışması: kaydedilmedi${s.conflict.kaynak ? ` (kayıtlı kâğıt: ${s.conflict.kaynak})` : ''}` : f ? [`${f} soru kontrol`, s.resultId == null || numarasiz ? okText : '', kq ? 'tarama zayıf' : '', bkYok ? BK_YOK : '', s.warn].filter(Boolean).join(' · ') : [bkYok ? BK_YOK : '', s.warn].filter(Boolean).join(' · ') || (kq ? `${okText} · tarama zayıf: ${kq}` : okText);
    const state = el('td', null, !s.ok || s.conflict ? 'kp-low' : bak ? 'kp-flag' : ''); state.append(el('span', text));
    if (q) { const b = el('button', 'Kontrol et', 'kp-link'); b.type = 'button'; b.addEventListener('click', () => openReview(s.id)); state.append(' ', b); }
    const noCell = tdN(s.ok ? s.no || '–' : '–'); if (s.ok && s.qr) noCell.title = 'Öğrenci karekoddan tanındı';
    const src = el('td'), see = el('button', s.label, 'kp-link'); see.type = 'button'; see.title = 'Kâğıdın tamamını göster'; see.addEventListener('click', () => showPaper(s)); src.append(see);
    if (ex && String(ex.id) !== $('rd-exam').value) src.append(` · sınav: ${ex.ad}`);
    const tr = trOf([tdN(i + 1), src, nm, noCell, who, s.ok ? (s.booklet || '–') : '–', state]);
    ['', 'Kaynak', 'Kâğıttaki ad', 'No', 'Öğrenci', 'Kitapçık', 'Durum'].forEach((l, k) => { if (l) tr.children[k].dataset.l = l; });
    tr.hidden = only && !bak;
    if (s.row && s.row.parentNode === tb) tb.replaceChild(tr, s.row); else tb.insertBefore(tr, tb.children[i] || null);
    s.row = tr; s.rowKey = key;
  });
  while (tb.children.length > session.length) tb.lastChild.remove();
  const q = queue().length, rv = !$('rd-review-panel').hidden;
  $('rd-summary').textContent = session.length ? `${session.length} sayfa: ${ok} okundu, ${session.length - ok} okunamadı, ${fl} kâğıtta kontrol gereken soru, ${unk} kâğıt öğrenciyle eşleşmedi${cf ? `, ${cf} kâğıtta numara çakışması (kaydedilmedi)` : ''}.` : '';
  $('rd-review').hidden = !q || rv; $('rd-review').textContent = `Şüphelileri kontrol et (${q})`;
  $('rd-tools').hidden = $('rd-list').hidden = !session.length; $('rd-empty').hidden = !!session.length || !exams.length;
  $('rd-undo').hidden = busy || rv || !lastTur().length; $('rd-done').hidden = busy || rv || !session.some((s) => s.resultId != null && !s.silindi);
  $('rd-done').classList.toggle('ba-btn-primary', !q);
  $('rd-only-box').hidden = !dikkat && !only; $('rd-only-n').textContent = dikkat;
  $('rd-only-none').hidden = !only || dikkat > 0;
  $('rd-noexam').hidden = !!exams.length; $('rd-source').hidden = !exams.length;
  $('rd-nostudent').hidden = !exams.length || !!students.length || !!(curExam() && curExam().anket);
  // öteki sekmelerdeyken de görünsün: Okuma sekmesinde karar bekleyen kâğıt sayısı
  const bd = $('rd-badge'); bd.hidden = !q; bd.textContent = q; bd.title = `${q} karar bekliyor`;
  renderWrongExam();
}
const BK_YOK = 'kitapçık türü okunamadı, puanlanmaz';
/** Kitapçıklı sınavda türü okunamayan kâğıt. */
const bookletMissing = (s, ex) => !!(ex && ex.booklet && !ex.anket && !(bookCount(ex) === 4 ? /^[A-D]$/ : /^[AB]$/).test(s.booklet || ''));
/** Kâğıdın tamamını pencerede gösterir (dosyayı arayıp açmak gerekmesin). */
function showPaper(s) {
  $('rd-paper-title').textContent = `${s.label}${s.ok && s.no && !s.anon ? ' · no ' + s.no : ''}`;
  $('rd-paper-why').textContent = s.ok ? '' : s.error || ''; $('rd-paper-img').src = s.img || ''; $('rd-paper').showModal(); $('rd-paper').scrollTop = 0;
}
$('rd-paper-close').addEventListener('click', () => $('rd-paper').close());
$('rd-paper').addEventListener('click', (e) => { if (e.target === $('rd-paper')) $('rd-paper').close(); });
$('rd-exam').addEventListener('change', renderRead);
// itiraz görüntüsü varsayılan açık; 180 günden eski görüntüler panel açılışında silinir
$('rd-keep').checked = localStorage.getItem('optik-gorsel') !== '0';
// kalıcı depolama: tarayıcı yer darlığında kurum verisini kendiliğinden silmesin. Chrome ve Edge çoğu kez sormadan verir,
// Firefox bir kez sorar; reddedilirse Kurum sekmesindeki düğmeyle yeniden istenebilir.
(async () => { try { if (navigator.storage && navigator.storage.persisted && !(await navigator.storage.persisted()) && (await DB.all('ogrenci')).length) await navigator.storage.persist(); } catch { /* düğmeyle istenebilir */ } })();
(async () => { try { const sinir = Date.now() - 180 * 864e5, eski = (await DB.all('sonuc')).filter((r) => r.gorsel && Date.parse(r.tarih || 0) < sinir); if (eski.length) await DB.dropImages(eski.map((r) => r.id)); } catch { /* temizlik sonraki açılışta yeniden denenir */ } })();
$('rd-keep').addEventListener('change', () => localStorage.setItem('optik-gorsel', $('rd-keep').checked ? '1' : '0'));
createDropzone({ el: $('rd-drop'), accept: 'application/pdf,.pdf,image/*', multiple: true, onFiles: (l) => readFiles(byName(l)) });
// tarama dosyaları ada göre sırayla okunur; dosya, kutunun dışına bırakılırsa tarayıcı onu açıp paneli kapatmasın
function byName(l) { return l.slice().sort((a, b) => collator.compare(a.name, b.name)); }
for (const t of ['dragover', 'drop']) window.addEventListener(t, (e) => {
  if (e.defaultPrevented || !e.dataTransfer || !Array.from(e.dataTransfer.types).includes('Files')) return;
  e.preventDefault();
  if (t === 'drop' && !$('p-okuma').hidden && e.dataTransfer.files.length) readFiles(byName(Array.from(e.dataTransfer.files))).catch(fail);
});

/* kontrol kuyruğu: şüpheli işaretler + öğrencisi belirsiz kâğıtlar (okunamayan numara, kayıtsız numara, numara çakışması) */
let rvHist = [], rvPx = null, rvOnce = null; // rvOnce: listeden seçilen kâğıt kuyruğun başına alınır
const idIssue = (s, known) => s.ok && !s.silindi && !s.idSkip && !s.anon && !!(s.conflict || !s.no || /\?/.test(s.no) || !known.has(s.no));
function queue() {
  const known = new Set(students.map((x) => x.no)), byId = new Map();
  for (const it of O.reviewQueue(session.filter((s) => !s.silindi))) { if (!byId.has(it.id)) byId.set(it.id, []); byId.get(it.id).push(it); }
  const out = [];
  for (const s of session) {
    const ex = examOf(s);
    if (idIssue(s, known)) out.push({ id: s.id, kind: 'kimlik' });
    // kitapçıklı sınavda türü okunamayan kâğıt puanlanamaz: kuyrukta kâğıt görüntüsüyle karar verilir
    if (s.ok && !s.silindi && !s.bkSkip && bookletMissing(s, ex)) out.push({ id: s.id, kind: 'kitapcik' });
    out.push(...(byId.get(s.id) || []));
  }
  return rvOnce == null ? out : [...out.filter((x) => x.id === rvOnce), ...out.filter((x) => x.id !== rvOnce)];
}
const duzeltilenMetni = (s) => `bu kâğıt daha önce okunup numarası ${s.conflict.no} yerine ${s.conflict.duzeltilen} yapılmış olabilir`;
const idWhy = (s) => (s.conflict && s.conflict.duzeltilen ? duzeltilenMetni(s) : s.conflict ? `${s.conflict.no} numarası başka bir kâğıtta kayıtlı` : !s.no ? 'öğrenci numarası okunamadı' : /\?/.test(s.no) ? `numara eksik okundu (${s.no})` : `${s.no} numarası öğrenci listesinde yok`);
const duz = (t) => String(t || '').toLocaleLowerCase('tr-TR').replace(/[çğıöşüâîû]/g, (c) => TR_ASCII[c]);
/** Okunan numara ile öğrencinin numarası benziyor mu: '?' her rakama uyar; bir hane farklı, eksik ya da fazla olabilir. */
function noBenzer(okunan, no) {
  const a = String(okunan || '').trim().replace(/\s/g, '?'); if (a.replace(/\?/g, '').length < 2) return false;
  if (a.length === no.length) { let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== '?' && a[i] !== no[i]) d++; return d <= 1; }
  const [k, u] = a.length < no.length ? [a, no] : [no, a]; if (u.length - k.length !== 1) return false;
  for (let i = 0; i < u.length; i++) { const v = u.slice(0, i) + u.slice(i + 1); if ([...k].every((c, j) => c === '?' || v[j] === '?' || c === v[j])) return true; }
  return false;
}
let rvTaken = new Set(); // bu sınavda kâğıdı kayıtlı öğrenci numaraları
function fillIdList(q) {
  const list = $('rd-rv-list'), it = queue()[0], s = it && session.find((x) => x.id === it.id), t = duz(q).split(/\s+/).filter(Boolean); list.textContent = '';
  const hits = students.filter((x) => { const h = duz(`${x.ad} ${x.no} ${x.sinif || ''}`); return t.every((w) => h.includes(w)); }).sort((a, b) => collator.compare(a.ad, b.ad));
  const g = [['Numarası benzeyenler', []], ['Kâğıdı henüz okunmayanlar', []], ['Bu sınavda kâğıdı kayıtlı olanlar', []]];
  for (const x of hits) g[rvTaken.has(x.no) ? 2 : s && noBenzer(s.conflict ? s.conflict.no : s.no, x.no) ? 0 : 1][1].push(x);
  let kalan = 200;
  for (const [ad, l] of g) {
    if (!l.length || !kalan) continue;
    const gr = el('optgroup'); gr.label = ad; for (const x of l.slice(0, kalan)) gr.append(new Option(`${x.ad} (${x.no}${x.sinif ? ', ' + x.sinif : ''})`, x.no)); list.append(gr); kalan -= Math.min(kalan, l.length);
  }
  // kendiliğinden seçim yalnızca tek sonuç ya da birebir numara varsa: Enter'a basınca kâğıt listenin başındaki öğrenciye yazılmasın
  const tam = hits.filter((x) => x.no === String(q || '').trim()), tek = t.length ? (tam.length === 1 ? tam[0] : hits.length === 1 ? hits[0] : null) : null;
  list.value = tek ? tek.no : ''; if (!tek) list.selectedIndex = -1;
}
let rvTok = 0, rvHazir = '', rvSon = 0; // rvHazir: ekranda çizimi biten soru; rvSon: son kararın zamanı
const rvAd = (it) => (it ? `${it.id}/${it.kind || it.q}` : 'bos');
/** Karar yalnızca ekranda duran soruya verilir: yeni soru çizilene kadar gelen tuş ve tıklama yok sayılır. */
function kararAl(it) {
  if (!rvHazir) return false;
  if (rvHazir !== rvAd(it)) { showReview().catch(fail); return false; } // kuyruk listeden değiştiyse önce yeni soru gösterilir
  rvHazir = ''; rvSon = Date.now(); return true;
}
async function showReview() {
  const tok = ++rvTok; // beklerken yeni karar verildiyse eski ekran yeninin üzerine çizilmez
  rvHazir = ''; $('rd-review-panel').setAttribute('aria-busy', 'true');
  const it = queue()[0], bt = $('rd-rv-buttons'); bt.textContent = '';
  const btn = (l, fn, cls) => {
    const b = el('button', l, 'ba-btn' + (cls ? ' ' + cls : '')); b.type = 'button'; b.disabled = fn !== closeReview; bt.append(b);
    b.addEventListener('click', (e) => { if ((e.detail > 1 || e.detail && e.pointerType === 'touch') && fn !== closeReview && Date.now() - rvSon < 500) return; fn(); }); // çift tıklamanın ikincisi sıradaki soruya gitmesin
  };
  const hazir = () => { if (tok !== rvTok) return; rvHazir = rvAd(it); $('rd-review-panel').setAttribute('aria-busy', 'false'); for (const b of bt.children) b.disabled = false; };
  $('rd-rv-id').hidden = true; $('rd-rv-keys').hidden = false;
  if (!it) { $('rd-rv-info').textContent = rvHist.length ? `Kuyruk boş. ${rvHist.length} karar verildi.` : 'Kontrol gerektiren kâğıt yok.'; $('rd-rv-canvas').hidden = true; $('rd-rv-keys').hidden = true; if (rvHist.length) btn('Sonuçlara geç', () => { closeReview(); $('rd-done').click(); }, 'ba-btn-primary'); if (rvHist.length) btn('Geri al', geriAl); btn('Kapat', closeReview); hazir(); return; }
  const s = session.find((x) => x.id === it.id), ogr = !s.conflict && !s.anon && students.find((x) => x.no === s.no), kim = `${s.label}${s.no ? ' · no ' + s.no : ''}${ogr ? ' · ' + ogr.ad : ''}`;
  if (it.kind === 'kimlik') {
    $('rd-rv-info').textContent = `${queue().length} karar kaldı · ${s.label} · öğrenci belirsiz: ${idWhy(s)}`;
    $('rd-rv-canvas').hidden = true; $('rd-rv-id').hidden = false; $('rd-rv-keys').hidden = true;
    const im = $('rd-rv-name'); im.hidden = !s.name; if (s.name) im.src = s.name;
    const kayitli = await DB.byExam(s.examId); if (tok !== rvTok) return;
    rvTaken = new Set(kayitli.filter((r) => !r.eslesmedi).map((r) => r.no));
    $('rd-rv-search').value = ''; fillIdList('');
    btn('Bu öğrenciye yaz', () => decideId($('rd-rv-list').value).catch(kararHata), 'ba-btn-primary');
    if (s.conflict) btn(s.conflict.duzeltilen ? `Ayrı kâğıt: ${s.conflict.no} numarasına yaz` : `Kayıtlı sonucu sil, ${s.conflict.no} numarasına yaz`, () => decideId('__force').catch(kararHata));
    btn(s.no && !/\?/.test(s.no) && !s.conflict ? 'Kayıtsız numarayla bırak' : s.conflict ? 'Atla (kaydedilmez)' : 'Atla (eşleşmemiş olarak saklanır)', () => decideId(null).catch(kararHata));
    btn('Kâğıdın tamamı', () => showPaper(s)); if (rvHist.length) btn('Geri al', geriAl); btn('Kapat', closeReview); hazir();
    return;
  }
  if (it.kind === 'kitapcik') {
    const ex = examOf(s), n = bookCount(ex);
    $('rd-rv-info').textContent = `${queue().length} karar kaldı · ${kim} · kitapçık türü okunamadı${s.booklet ? ` (${s.booklet})` : ''}: kâğıda bakıp seçin`;
    $('rd-rv-keys').hidden = true;
    // kâğıdın görüntüsü: kitapçık alanına kâğıda gitmeden bakılabilsin (sayfa genişliğe sığdırılır)
    const cv = $('rd-rv-canvas'); let resim = null; cv.hidden = !s.img;
    if (s.img) { const im = new Image(); im.src = s.img; resim = im.decode().then(() => { if (tok !== rvTok) return; const W = Math.min(720, im.naturalWidth), H = Math.round(im.naturalHeight * W / im.naturalWidth); cv.width = W; cv.height = H; cv.getContext('2d').drawImage(im, 0, 0, W, H); }).catch(() => { cv.hidden = true; }); }
    // öneri: kâğıdın cevapları hangi kitapçığın anahtarıyla en çok doğru veriyorsa (karar yine kullanıcınındır)
    const ans = ansToStr(s.answers), dogru = [...O.LET.slice(0, n)].map((L) => { const k = effKey(ex, L) || ''; let d = 0; for (let q = 0; q < k.length; q++) if (k[q] !== '-' && ans[q] === k[q]) d++; return [L, d]; }).sort((x, y) => y[1] - x[1]);
    if (dogru.length > 1 && dogru[0][1] >= Math.max(5, dogru[1][1] * 1.15)) $('rd-rv-info').textContent += ` · öneri: ${dogru[0][0]} (${dogru[0][1]} doğru; ${dogru[1][0]} ile ${dogru[1][1]})`;
    for (const L of O.LET.slice(0, n)) btn(L, () => decideBk(L), dogru[0] && dogru[0][0] === L && dogru[0][1] >= Math.max(5, (dogru[1] || [0, 0])[1] * 1.15) ? 'ba-btn-primary' : '');
    btn('Atla (puanlanmaz)', () => decideBk(null));
    if (rvHist.length) btn('Geri al', geriAl); btn('Kapat', closeReview);
    await resim; hazir();
    return;
  }
  const a = s.answers[it.q], soru = `${queue().length} karar kaldı · ${kim} · ${it.q + 1}. soru · ${a.st === 'cift' ? 'çift işaret' : O.why(a)}`;
  if (!rvPx || rvPx.id !== s.id) $('rd-rv-info').textContent = `${s.label} açılıyor…`; // soru, görüntüsüyle birlikte yazılır
  $('rd-rv-canvas').hidden = false;
  for (let k = 0; k < s.choices; k++) btn(O.LET[k], () => decide(k), a.pick === k ? 'ba-btn-primary' : '');
  btn('Boş', () => decide(-1)); btn('Geçersiz', () => decide(-2)); btn(`Okunduğu gibi (${a.pick >= 0 ? O.LET[a.pick] : a.pick === -2 ? 'geçersiz' : 'boş'})`, () => decide(a.pick));
  btn('Kâğıdın tamamı', () => showPaper(s)); if (rvHist.length) btn('Geri al', geriAl); btn('Kapat', closeReview);
  if (!rvPx || rvPx.id !== s.id) { const d = await pixelsOf(s).catch((err) => { $('rd-rv-info').textContent = soru; hazir(); throw err; }); if (tok !== rvTok) return; rvPx = { id: s.id, d }; }
  drawRow($('rd-rv-canvas'), s, it.q, rvPx.d); $('rd-rv-info').textContent = soru; hazir();
}
/** Karar verilince sıradaki soru hemen gösterilir, kayıt arkada tamamlanır: hızlı basılan tuş görülmemiş soruya gitmesin. */
async function afterDecision(s) {
  const p = saveSheet(s).catch(fail), next = queue()[0]; renderRead();
  if (!next || next.kind) await p; // kuyruk biterken ya da öğrenci seçimine geçerken önce kayıt tamamlanır
  showReview().catch(fail); focusReview();
  await p; renderRead();
}
async function decide(pick) {
  const it = queue()[0]; if (!it || it.kind || !kararAl(it)) return;
  const s = session.find((x) => x.id === it.id), a = s.answers[it.q];
  rvHist.push({ s, q: it.q, pick: a.pick, st: a.st }); a.pick = pick; a.st = 'elle';
  await afterDecision(s);
}
/** Kitapçık türü okunamayan kâğıt için karar: 'A'…'D' ya da null (atla). */
async function decideBk(L) {
  const it = queue()[0]; if (!it || it.kind !== 'kitapcik' || !kararAl(it)) return;
  const s = session.find((x) => x.id === it.id);
  rvHist.push({ s, kind: 'kitapcik', booklet: s.booklet, skip: s.bkSkip });
  if (L === null) s.bkSkip = true; else { s.booklet = L; s.bkElle = true; }
  await afterDecision(s);
}
/** Öğrencisi belirsiz kâğıt için karar: no (öğrenci numarası), '__force' (kayıtlı sonucun yerine yaz) ya da null (atla). */
async function decideId(no) {
  const it = queue()[0]; if (!it || it.kind !== 'kimlik') return;
  if (no === '') { showError($('kp-error'), 'Önce listeden öğrenciyi seçin.'); return; }
  if (!kararAl(it)) return;
  const s = session.find((x) => x.id === it.id);
  const h = { s, kind: 'kimlik', no: s.no, conflict: s.conflict, skip: s.idSkip, rid: s.resultId };
  showError($('kp-error'), null);
  if (no === null) s.idSkip = true;
  else {
    if (no !== '__force') s.no = no;
    if (!(await saveSheet(s, no === '__force'))) { showError($('kp-error'), `${no} numaralı öğrencinin bu sınavda başka bir kâğıdı kayıtlı. Başka öğrenci seçin ya da kayıtlı sonucu silip bu kâğıdı yazın.`); if (h.rid == null) { s.no = h.no; s.conflict = h.conflict; } renderRead(); await showReview(); return; }
  }
  if (no !== null) { h.over = s.over; h.overSheets = s.overSheets; }
  rvHist.push(h); renderRead(); await showReview(); focusReview();
}
async function undo() {
  if (!rvHist.length || !kararAl(queue()[0])) return;
  const h = rvHist.pop();
  if (h.kind === 'kitapcik') { Object.assign(h.s, { booklet: h.booklet, bkSkip: h.skip }); await saveSheet(h.s); }
  else if (h.kind === 'kimlik') {
    const ilk = h.rid == null && h.s.resultId != null; // kâğıt bu kararla ilk kez kaydedildi
    if (ilk) { if (!h.over) await DB.del('sonuc', h.s.resultId); Object.assign(h.s, { resultId: null, replaced: false, dup: false }); }
    if (h.over && h.s.overs) h.s.overs = h.s.overs.filter((o) => o.rec !== h.over);
    Object.assign(h.s, { no: h.no, conflict: h.conflict, idSkip: h.skip });
    if (h.rid != null) await saveSheet(h.s);
    if (h.over) { await DB.put('sonuc', h.over); for (const t of h.overSheets || []) t.silindi = false; } // karar başka bir sonucun yerine yazdıysa o sonuç geri konur
  } else { Object.assign(h.s.answers[h.q], { pick: h.pick, st: h.st }); await saveSheet(h.s); }
  renderRead(); await showReview(); focusReview();
}
/** Kayıt hata verirse soru yeniden gösterilir, kuyruk kilitli kalmaz. */
const kararHata = (err) => { fail(err); return showReview().catch(fail); };
const geriAl = () => undo().catch(kararHata);
function closeReview() { $('rd-review-panel').hidden = true; rvPx = null; rvOnce = null; renderRead(); ($('rd-review').hidden ? $('rd-done') : $('rd-review')).focus(); }
const focusReview = () => { if (!$('rd-rv-id').hidden) $('rd-rv-search').focus(); else $('rd-review-panel').focus(); };
/** Kontrol kuyruğunu açar; id verilirse o kâğıttan başlar. */
async function openReview(id = null) { rvHist = []; rvOnce = id; rvSon = Date.now(); $('rd-review-panel').hidden = false; renderRead(); $('rd-review-panel').focus(); await showReview(); focusReview(); $('rd-review-panel').scrollIntoView({ block: 'nearest' }); }
$('rd-review').addEventListener('click', () => openReview().catch(fail));
$('rd-rv-search').addEventListener('input', () => fillIdList($('rd-rv-search').value));
$('rd-rv-search').addEventListener('keydown', (e) => {
  const L = $('rd-rv-list');
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); if (L.length) L.selectedIndex = Math.max(0, Math.min(L.length - 1, L.selectedIndex + (e.key === 'ArrowDown' ? 1 : -1))); }
  else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) decideId(L.value).catch(kararHata); }
});
$('rd-rv-list').addEventListener('dblclick', () => decideId($('rd-rv-list').value).catch(kararHata));
$('rd-review-panel').addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape') { closeReview(); e.preventDefault(); return; }
  // öğrenci arama kutusunda ve listede harfler aramaya gider
  if (e.target.closest && e.target.closest('#rd-rv-id')) return;
  if (e.repeat && e.key !== 'Tab') { e.preventDefault(); return; } // basılı tutulan tuş tek basış sayılır
  if (e.key === 'Enter' && e.target !== $('rd-review-panel')) return;
  const it = queue()[0], k = e.key.toUpperCase(), li = O.LET.indexOf(k), s = it && session.find((x) => x.id === it.id);
  if (e.key === 'ArrowLeft' || e.key === 'Backspace') geriAl();
  else if (!it || it.kind) return;
  else if (k.length === 1 && li >= 0 && li < s.choices) decide(li);
  else if (e.key === '0') decide(-1);
  else if (k === 'X') decide(-2);
  else if (e.key === 'Enter' && e.target === $('rd-review-panel')) decide(s.answers[it.q].pick);
  else return;
  e.preventDefault();
});

/* kaynaklar: tarama köprüsü, klasör izleme, kamera */
const NO_BRIDGE = 'Tarama köprüsüne ulaşılamadı. Köprü, tarama cihazını bu sayfadan çalıştıran küçük bir Windows programıdır. Kuruluysa çalıştığını denetleyin; Chrome ya da Edge "yerel ağdaki cihazlara erişim" izni sorarsa İzin ver deyin. Kurulu değilse cihazınızı bir klasöre kaydedecek biçimde ayarlayıp "Tarama klasörünü izle"yi kullanın ya da PDF\'i yukarıya bırakın.';
async function bridgeReady() {
  let st = await bridgeStatus();
  if (!st) { $('rd-source-info').textContent = NO_BRIDGE; return null; }
  if (!st.eslesik) {
    $('rd-source-info').textContent = 'Köprü bu sayfayı ilk kez görüyor. Ekranda açılan "4D1A Tarama Köprüsü · Eşleştirme" penceresinde Evet deyin…';
    try { await bridgePair(); } catch (err) { $('rd-source-info').textContent = err.message; return null; }
    st = await bridgeStatus();
    if (!st || !st.eslesik) { $('rd-source-info').textContent = 'Eşleştirme tamamlanamadı. Köprüyü yeniden başlatıp tekrar deneyin.'; return null; }
  }
  if (!st.cihazlar || !st.cihazlar.length) { $('rd-source-info').textContent = 'Köprü çalışıyor ama bağlı tarama cihazı bulunamadı. Cihazın açık, bilgisayara bağlı ve sürücüsünün kurulu olduğunu kontrol edin.'; return null; }
  const sel = $('rd-device'), prev = sel.value;
  sel.replaceChildren(...st.cihazlar.map((c) => new Option(c.ad, c.id)));
  if (st.cihazlar.some((c) => c.id === prev)) sel.value = prev;
  if ($('rd-bridge-opts').hidden) { $('rd-bridge-opts').hidden = false; await showCaps(); }
  return st;
}
async function showCaps() {
  $('rd-duplex-box').hidden = true; $('rd-blank-box').hidden = true;
  try {
    const y = await bridgeCaps($('rd-device').value);
    $('rd-duplex-box').hidden = !y.cift; $('rd-blank-box').hidden = !y.bos;
    // çift yüz yalnızca boş arka yüzler atılabiliyorsa varsayılan açık olur
    $('rd-duplex').checked = !!(y.cift && y.bos);
  } catch { /* yetenek okunamadı: varsayılanlarla taranır */ }
}
$('rd-device').addEventListener('change', showCaps);
$('rd-bridge').addEventListener('click', async () => {
  if (busy) return;
  if (!curExam()) { showError($('kp-error'), 'Önce okunacak sınavı seçin.'); return; }
  if (await limitReached() || busy) return;
  setBusy(true); let n = 0; const ex = curExam(); // eşleştirme sorusu beklenirken ikinci basış ikinci tarama başlatmasın
  showError($('kp-error'), null); status(''); $('rd-source-info').textContent = 'Tarama köprüsü aranıyor…';
  const st = await bridgeReady().catch((err) => { fail(err); $('rd-source-info').textContent = ''; return null; });
  if (!st) { okumaBitti(); return; }
  const dev = st.cihazlar.find((c) => c.id === $('rd-device').value) || st.cihazlar[0];
  const opt = { cihaz: dev.id, dpi: 200, renk: 'gri', cift: !$('rd-duplex-box').hidden && $('rd-duplex').checked, bos: $('rd-blank-box').hidden || $('rd-blank').checked };
  try {
    $('rd-source-info').textContent = `${dev.ad} ile taranıyor…`;
    const tur = ++turSeq;
    await bridgeScan(opt, async (blob, k) => { if (okuma.dur) throw DURDU; await addCanvas(blob, `Tarama · s.${k}`, ex.id, tur); n = k; }, (x) => { $('rd-source-info').textContent = `${dev.ad}: ${x.sayfa} sayfa tarandı${x.durum === 'bitti' ? '.' : '…'}${x.hata && x.durum === 'bitti' ? ' ' + x.hata : ''}`; });
    status(`${n} sayfa tarandı ve okundu.`);
  } catch (err) {
    status(n ? `${n} sayfa okundu; tarama tamamlanmadı.` : '');
    if (err === DURDU) $('rd-source-info').textContent = 'Tarama durduruldu. Besleyicide kalan ve okunmayan kâğıtları yeniden taratın.'; else { $('rd-source-info').textContent = ''; fail(err); }
  }
  okumaBitti();
});
let watch = null;
if ('showDirectoryPicker' in window) {
  $('rd-watch').hidden = false;
  $('rd-watch').addEventListener('click', async () => {
    if (watch) { clearInterval(watch.t); watch = null; $('rd-watch').textContent = 'Tarama klasörünü izle'; $('rd-source-info').textContent = 'İzleme durduruldu.'; return; }
    if (!curExam()) { showError($('kp-error'), 'Önce okunacak sınavı seçin.'); return; }
    let dir; try { dir = await window.showDirectoryPicker({ id: 'optik-tarama', mode: 'read' }); } catch { return; }
    showError($('kp-error'), null); status('');
    const seen = new Set(), size = new Map(), RE = /\.(pdf|jpe?g|png)$/i;
    for await (const [name, h] of dir.entries()) if (h.kind === 'file' && RE.test(name)) { const f = await h.getFile(); seen.add(`${name}|${f.size}|${f.lastModified}`); }
    let count = 0, polling = false;
    watch = { t: setInterval(async () => {
      if (busy || polling || !watch) return;
      polling = true;
      try {
        const fresh = [];
        for await (const [name, h] of dir.entries()) {
          if (h.kind !== 'file' || !RE.test(name)) continue;
          const f = await h.getFile(), key = `${name}|${f.size}|${f.lastModified}`; if (seen.has(key)) continue;
          if (size.get(name) !== f.size) { size.set(name, f.size); continue; }
          fresh.push({ f, name, key });
        }
        // bu sırada başka bir okuma başladıysa dosyalar okundu sayılmaz, sonraki turda alınır
        if (fresh.length && !busy && watch) {
          for (const x of fresh) { size.delete(x.name); seen.add(x.key); }
          count += fresh.length; await readFiles(fresh.map((x) => x.f).sort((a, b) => a.lastModified - b.lastModified || collator.compare(a.name, b.name)));
          if (watch) $('rd-source-info').textContent = `"${dir.name}" izleniyor · ${count} yeni dosya okundu.`;
        }
      } catch { if (watch) clearInterval(watch.t); watch = null; $('rd-watch').textContent = 'Tarama klasörünü izle'; $('rd-source-info').textContent = ''; showError($('kp-error'), 'Tarama klasörüne erişim kesildi, izleme durdu. Klasörün yerinde olduğunu denetleyip "Tarama klasörünü izle"ye yeniden basın; bu arada klasöre düşen kâğıtları yukarıdan dosya olarak seçin.'); }
      polling = false;
    }, 1500) };
    $('rd-watch').textContent = 'İzlemeyi durdur';
    $('rd-source-info').textContent = `"${dir.name}" izleniyor. Klasöre düşen her yeni kâğıt kendiliğinden okunur${seen.size ? ` (klasörde önceden bulunan ${seen.size} dosya okunmadı; gerekiyorsa yukarıdan dosya olarak seçin)` : ''}.`;
  });
}
let cam = null;
async function stopCam() { if (cam) cam.stop(); cam = null; $('rd-camera').textContent = 'Kamerayla oku'; $('rd-camera').disabled = busy; $('rd-camera-box').hidden = true; $('rd-torch').textContent = 'Feneri aç'; }
$('rd-camera').addEventListener('click', async () => {
  if (cam) { stopCam(); return; }
  if (!curExam()) { showError($('kp-error'), 'Önce okunacak sınavı seçin.'); return; }
  if (formOf(curExam())) { showError($('kp-error'), 'Kamerayla okuma yalnızca 4D1A formunda çalışır. Yayınevi formlarını tarayıcıyla tarayın.'); return; }
  if (await limitReached()) return;
  $('rd-camera-box').hidden = false; $('rd-camera').textContent = 'Kamerayı kapat'; $('rd-camera-box').scrollIntoView({ block: 'start' });
  try {
    let k = 0, okunan = 0, son = '';
    const msg = { ara: 'Kâğıdı dört köşesi görünecek şekilde kameraya tutun.', sabit: 'Kâğıt görüldü, sabit tutun…', bulanik: 'Görüntü bulanık; telefonu biraz uzaklaştırıp sabit tutun.', bekle: 'Kâğıt okundu. Sıradaki kâğıda geçin.', hazir: 'Hazır: sıradaki kâğıdı tutun.', cekildi: 'Çekildi, okunuyor…' };
    const show = (s) => { $('rd-camera-state').textContent = `${msg[s] || ''}${okunan ? ` · ${okunan} kâğıt okundu` : ''}${son}`; };
    cam = await startCamera($('rd-video'), {
      onSheet: async (c) => {
        k++; let r;
        try { r = await addCanvas(c, `Kamera · ${k}`); } catch (err) { if (!(err instanceof HakBitti)) throw err; stopCam(); fail(err); return; }
        // okunan kâğıdın kime yazıldığı kameranın altında görünsün: yanlış eşleşme kâğıt eldeyken fark edilir
        if (r.ok) { okunan++; const o = students.find((x) => x.no === r.no); son = ` · son: ${r.anon ? 'anonim' : r.conflict ? `${r.conflict.no} (numara çakışması, kaydedilmedi)` : o ? `${o.ad} (${o.no})` : r.no ? `${r.no} (listede yok)` : 'numara okunamadı'}`; $('rd-source-info').textContent = ''; }
        // kamerada okunamayan ya da çok şüpheli işaret çıkan kâğıt: ışık/açı uyarısı
        if (!r.ok) $('rd-source-info').textContent = `Kamera · ${k} okunamadı: ${r.error} Kâğıdı düz bir zemine koyup tepeden çekin.`;
        else if (flagsOf(r) >= 5) $('rd-source-info').textContent = `Kamera · ${k}: ${flagsOf(r)} soru kontrol gerektiriyor. Gölge ya da parlama olabilir; ışığı arkanıza alın${cam && cam.hasTorch ? ' ya da feneri açın' : ''}.`;
      },
      onState: show,
    });
    $('rd-torch').hidden = !cam.hasTorch; $('rd-torch').setAttribute('aria-pressed', 'false');
    show('ara');
  } catch (err) { stopCam(); fail(new Error(err && err.name === 'NotAllowedError' ? 'Kamera izni verilmedi. Tarayıcının adres çubuğundan kamera iznini açın.' : (err.message || 'Kamera açılamadı.'))); }
});
$('rd-snap').addEventListener('click', () => cam && cam.snap());
$('rd-torch').addEventListener('click', async () => {
  if (!cam) return; const on = $('rd-torch').getAttribute('aria-pressed') !== 'true';
  try { await cam.torch(on); $('rd-torch').setAttribute('aria-pressed', String(on)); $('rd-torch').textContent = on ? 'Feneri kapat' : 'Feneri aç'; } catch { $('rd-torch').hidden = true; }
});
$('rd-camera-stop').addEventListener('click', stopCam);

/* ---------- sonuçlar ---------- */
/** Sınavın satırları: öğrenci bilgisi + değerlendirme + sıralar. */
async function examRows(ex) {
  const P = ex.scoreType ? await loadParams(ex.scoreType).catch(() => null) : null;
  const byNo = new Map(students.map((s) => [s.no, s]));
  const rows = (await DB.byExam(ex.id)).map((r) => { const st = byNo.get(r.no) || {}; return { ...r, ad: st.ad || '', sinif: st.sinif || '', veliTel: st.veliTel || '', key: keyOf(ex, r), ev: evaluate(ex, r, P) }; });
  return rank(rows, ex.scoreType && P ? 'puan' : 'net');
}
/** Son anahtar/iptal değişikliğinin etkisi: neti ya da sırası değişen öğrenciler. */
function renderKeyChange(ex) {
  const box = $('rs-keychange'), d = ex.anahtarDegisim; box.hidden = !d; $('rs-kc-rows').textContent = '';
  if (!d) return;
  const byNo = new Map(students.map((s) => [s.no, s])), f = (v) => (v == null ? '–' : fmt(v)), pn = (v, p) => f(v) + (p == null ? '' : ` (${fmt(p)} puan)`);
  $('rs-kc-sum').textContent = `Son puanlama değişikliği (${new Date(d.tarih).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}): ${d.toplam} kâğıttan ${d.degisen.length} öğrencinin neti ya da sırası değişti.${d.degisen.length ? ' Karne ve veli bağlantısı gönderdiyseniz bu öğrencilere yenisini iletin.' : ''}`;
  for (const c of d.degisen) $('rs-kc-rows').append(trOf([tdN(c.no), (byNo.get(c.no) || {}).ad || '', tdN(pn(c.eskiNet, c.eskiPuan)), tdN(pn(c.yeniNet, c.yeniPuan)), tdN(c.eskiSira ?? '–'), tdN(c.yeniSira ?? '–')]));
}
$('rs-kc-xlsx').addEventListener('click', () => {
  const ex = curResExam(); if (!ex || !ex.anahtarDegisim) return;
  const byNo = new Map(students.map((s) => [s.no, s]));
  xlsxDownload([['No', 'Ad soyad', 'Şube', 'Eski net', 'Yeni net', 'Eski puan', 'Yeni puan', 'Eski sıra', 'Yeni sıra'], ...ex.anahtarDegisim.degisen.map((c) => [c.no, (byNo.get(c.no) || {}).ad || '', (byNo.get(c.no) || {}).sinif || '', c.eskiNet, c.yeniNet, c.eskiPuan ?? '', c.yeniPuan ?? '', c.eskiSira, c.yeniSira])], `anahtar-degisikligi-${fileSafe(ex.ad)}.xlsx`, 'Değişenler').catch(fail);
});
const curResExam = () => exams.find((x) => String(x.id) === $('rs-exam').value) || null;
let lastRows = [], lastAbsent = [];
const netSira = (x) => (x.ev.ok && !x.eslesmedi ? x.ev.net : -1e9);
// Aynı anda başlayan iki çizim satırları iki kez yazmasın: yalnızca son başlayan çizim ekrana yazar.
let resTur = 0, anTur = 0, prTur = 0;
async function renderResults() {
  const tur = ++resTur, ex = curResExam(), head = $('rs-head'), tb = $('rs-rows'), tiles = $('rs-tiles'); head.textContent = ''; tb.textContent = ''; tiles.textContent = ''; $('rs-links-box').hidden = true;
  if (!ex) { $('rs-info').textContent = 'Sınav yok.'; lastRows = []; return; }
  await kayitSirasi; // yazılmakta olan karar da sonuçlara girsin
  const all = await examRows(ex); if (tur !== resTur) return;
  const sinif = $('rs-sinif').value, sort = $('rs-sort').value;
  renderKeyChange(ex);
  let rows = all.filter((x) => !sinif || x.sinif === sinif);
  rows.sort(sort === 'no' ? (a, b) => collator.compare(a.no, b.no) : sort === 'net' ? (a, b) => netSira(b) - netSira(a) || collator.compare(a.no, b.no) : (a, b) => (a.sira || 1e9) - (b.sira || 1e9));
  lastRows = rows; aktarimUi.refresh();
  $('rs-sort-note').textContent = sort === 'net' && rows.some((x) => x.ev.puan != null) ? 'Satırlar nete göre dizildi. "Sıra" ve "Şube sırası" sütunları puana göredir; karnede de bu sıra yazar.' : '';
  const av = averages(rows), hasP = rows.some((x) => x.ev.puan != null);
  for (const [l, v] of [['Öğrenci', av.n], ['Ortalama net', av.n ? fmt(av.net) : '–'], ['En yüksek net', av.n ? fmt(av.max) : '–'], ...(hasP ? [['Ortalama puan', fmt(av.puan)]] : [])]) { const d = el('div'); d.append(el('span', l), el('b', String(v))); tiles.append(d); }
  const secs = ex.sections || [];
  const cols = ['Sıra', 'Şube sırası', 'No', 'Ad soyad', 'Sınıf', ...(ex.booklet ? ['Kitapçık'] : []), 'D', 'Y', 'B', 'Net', ...secs.map((s) => `${s.name}`), ...(ex.scoreType ? [scoreLabel(SCORE_TYPES[ex.scoreType].ad).ad] : []), ''];
  const act0 = 5 + (ex.booklet ? 1 : 0); // sayı sütunları numaradan sonraki bilgi sütunlarının ardından başlar
  cols.forEach((c, i) => { const th = el('th', c, i < 3 || (i >= act0 && c) ? 'n' : ''); if (!c) { th.className = 'kp-act'; th.append(el('span', 'İşlem', 'visually-hidden')); } if (c === 'Ad soyad') th.classList.add('kp-ad'); if (ex.scoreType && i === cols.length - 2) th.title = SCORE_TYPES[ex.scoreType].ad; head.append(th); });
  for (const x of rows) {
    const act = el('td', null, 'kp-act'), k = el('button', 'Karne', 'kp-link'), dk = el('button', 'Döküm', 'kp-link'), ed = el('button', 'Düzelt', 'kp-link'), dl = el('button', 'Sil', 'kp-link');
    k.type = dk.type = ed.type = dl.type = 'button'; dk.setAttribute('aria-label', `Döküm: ${x.ad || x.no}`);
    dk.addEventListener('click', () => toggleBreakdown(ex, x, dk.closest('tr'), cols.length, { onDeleteImage: async () => { const r = await DB.get('sonuc', x.id); if (r) { delete r.gorsel; delete r.gorselGeo; await DB.put('sonuc', r); } delete x.gorsel; delete x.gorselGeo; status(`${x.ad || x.no} kâğıt görüntüsü silindi.`); } })); k.setAttribute('aria-label', `Karne: ${x.ad || x.no}`); ed.setAttribute('aria-label', `Düzelt: ${x.ad || x.no} sonucu`); dl.setAttribute('aria-label', `Sil: ${x.ad || x.no} sonucu`);
    k.addEventListener('click', () => { const w = rowIssue(ex, x); if (w && !armed(k, `${w}. Yine de indir?`)) return; downloadReports(ex, [x], all).catch(fail); });
    ed.addEventListener('click', () => editResult(ex, x, ed.closest('tr'), cols.length));
    dl.addEventListener('click', async () => {
      // iki adımlı silme: ilk tıklama onay ister
      if (!dl.dataset.sure) { dl.dataset.sure = '1'; dl.textContent = 'Silinsin mi? Evet'; dl.classList.add('kp-danger'); setTimeout(() => { if (dl.isConnected) { delete dl.dataset.sure; dl.textContent = 'Sil'; dl.classList.remove('kp-danger'); } }, 5000); return; }
      try { await DB.del('sonuc', x.id); for (const s of sessionOf(x.id)) s.silindi = true; status(`${x.ad || x.no} sonucu silindi.`); await loadAll(); if (!$('p-sonuc').hidden) await renderResults(); } catch (err) { fail(err); }
    });
    if (x.ev.ok) act.append(k, document.createTextNode(' · '), dk, document.createTextNode(' · ')); act.append(ed, document.createTextNode(' · '), dl);
    const adCell = x.ad ? el('td', x.ad, 'kp-ad') : el('td', 'kayıtlı değil', 'kp-flag'); if (x.kontrol > 0) adCell.append(el('span', ` · ${x.kontrol} soru kontrol bekliyor`, 'kp-flag'));
    const cells = [tdN(x.sira || '–'), tdN(x.subeSira ? `${x.subeSira}/${x.subeN}` : '–'), tdN(x.no), adCell, el('td', x.sinif || '', 'kp-sinif'), ...(ex.booklet ? [x.booklet || '–'] : [])];
    if (x.ev.ok) cells.push(tdN(x.ev.D), tdN(x.ev.Y), tdN(x.ev.B), tdN(fmt(x.ev.net)), ...x.ev.secs.map((s) => tdN(fmt(s.net))), ...(ex.scoreType ? [tdN(fmt(x.ev.puan))] : []));
    else cells.push(ex.anket ? el('td', 'anket (Analiz sekmesinde)') : el('td', ex.booklet && !x.booklet ? 'kitapçık türü yok' : 'anahtar yok', 'kp-flag'), '', '', '', ...secs.map(() => ''), ...(ex.scoreType ? [''] : []));
    cells.push(act); tb.append(trOf(cells));
  }
  const ipList = Object.entries(ex.iptal || {}).filter(([, q]) => q.length);
  const ipNote = ipList.length ? ` İptal edilen sorular: ${ipList.map(([L, q]) => `${ex.booklet ? L + ' ' : ''}${q.join(', ')}`).join(' · ')} (${ex.iptalKural === 'dogru' ? 'herkese doğru sayıldı' : ex.iptalKural === 'olcekle' ? 'değerlendirme dışı; kalan soruların değeri yeniden hesaplandı' : 'değerlendirme dışı'}).${ex.sira && ex.booklet ? ' A kitapçığında iptal edilen soru diğer kitapçıklarda kendi sırasıyla iptal edildi.' : ''}${!ex.iptalKural ? ' Bu sınav eski kuralla puanlanıyor: iptal edilen soru düşülüyor ama kalan soruların değeri yeniden hesaplanmıyor. MEB ve ÖSYM usulü için sınavı düzenleyip iptal kuralını "değerlendirme dışı, kalan sorular yeniden ölçeklenir" yapın.' : ''}` : '';
  renderAbsent(ex, all, sinif);
  if (!$('rs-fixed-box').hidden) fixedPreview();
  renderPending(ex, rows);
  const puanYok = ex.scoreType && /^(kpss|ales-|dgs-)/.test(ex.scoreType);
  $('rs-info').textContent = rows.length ? `${puanYok ? 'KPSS, ALES ve DGS gibi başvuru sınavlarında puan gösterilmez: resmî puan aday kitlesine göre hesaplanır ve başvuruda sabit eşikle karşılaştırılır; buradaki tahmin bunun için güvenilir değil. Sıralama net üzerinden yapılır.' : ex.scoreType ? 'Puanlar tahminidir, resmî puan değildir: resmî puan bütün adayların ortalaması ve standart sapmasıyla hesaplanır, bu tahmin ondan onlarca puan sapabilir. Öğrenciler arası sıralama ve gelişim için kullanın.' : ''}${ipNote}`.trim() : 'Bu sınav için henüz sonuç yok. Okuma sekmesinden kâğıtları okutun.';
}
/* Yayın öncesi denetim: kontrol bekleyen işaret ve kayıtsız numara varken karne ve veli bağlantısı uyarıyla verilir. */
let pendingOf = { exId: null, kontrol: 0, kayitsiz: 0 }, publishAck = null;
/** Yazılı sorusu olan sınavda öğrencinin puanı girilmemiş soru sayısı. */
const yaziliEksik = (ex, x) => ((ex.yazili || []).length && x.ev.ok && !x.eslesmedi ? combined(ex, x.ev, (ex.yaziliPuan || {})[x.no] || []).eksik : 0);
const sinavUyari = (x) => (x.sinavOnay ? '' : x.sinavUyari || '');
/** Tek karnede uyarılacak sorun ('' yoksa). */
const rowIssue = (ex, x) => (x.kontrol > 0 ? 'Kontrol bekliyor' : !x.ad ? 'Öğrenci kayıtlı değil' : sinavUyari(x) ? 'Kâğıt bu sınava ait olmayabilir' : x.ev.kitapcikUyari ? 'Kitapçık türü şüpheli' : yaziliEksik(ex, x) ? 'Yazılı puanı eksik' : pendingOf.exId === ex.id && pendingOf.anahtar ? 'Cevap anahtarı eksik' : '');
function renderPending(ex, all) {
  const k = all.filter((r) => r.kontrol > 0), u = ex.anket ? [] : all.filter((r) => !r.ad);
  const kb = ex.booklet && !ex.anket && ex.keyA ? all.filter((r) => !r.ev.ok && !/^[A-D]$/.test(r.booklet || '')) : [], ks = all.filter((r) => r.ev.ok && r.ev.kitapcikUyari);
  const su = all.filter(sinavUyari), ye = all.filter((r) => yaziliEksik(ex, r) > 0);
  pendingOf = { exId: ex.id, kontrol: k.length + kb.length + ks.length + su.length, kayitsiz: u.length, yazili: ye.length };
  const box = $('rs-warn');
  const parts = [];
  if (k.length) parts.push(`${k.length} kâğıtta karara bağlanmamış şüpheli işaret var (toplam ${k.reduce((t, r) => t + r.kontrol, 0)} soru). Okuma sekmesinde "Şüphelileri kontrol et" ile tek tek karara bağlayın.${k.some((r) => !sessionOf(r.id).length) ? ' Okuma listesinde olmayan kâğıtları önce yeniden okutun; verdiğiniz kararlar korunur.' : ''} Toplu kabul yalnızca soluk işaretleri kapatır; okuyucunun seçtiği şıkkı doğru sayar, bu yüzden son çare olarak kullanın.`);
  if (kb.length) parts.push(`${kb.length} kâğıtta kitapçık türü okunamadı; bu öğrenciler puanlanmadı ve sıralamada yok. "Düzelt" ile kitapçık türünü seçin.`);
  if (ks.length) parts.push(`${ks.length} kâğıt başka bir kitapçığın anahtarıyla çok daha yüksek puan alıyor; öğrenci kitapçık türünü yanlış kodlamış olabilir (${ks.slice(0, 5).map((r) => `${r.no}: ${r.booklet} yerine ${r.ev.kitapcikUyari}?`).join(', ')}${ks.length > 5 ? '…' : ''}). Kâğıda bakıp "Düzelt" ile değiştirin.`);
  if (su.length) parts.push(`${su.length} kâğıt bu sınava ait olmayabilir: ${su.slice(0, 5).map((r) => `${r.eslesmedi ? 'numarasız kâğıt' : r.no} (${r.sinavUyari === 'baska' ? 'başka sınavın formu' : 'soru sayısı farklı'})`).join(', ')}${su.length > 5 ? '…' : ''}. Yanlış sınava okunduysa silin; doğruysa "Düzelt" ile onaylayın.`);
  if (ye.length) parts.push(`${ye.length} öğrencinin yazılı puanı eksik; karnelerinde toplam puan yerine "yazılı puanı eksik" yazar.`);
  const ue = u.filter((r) => r.eslesmedi).length, ot = u.filter((r) => r.eslesmedi && r.olasiTekrar).length;
  // anahtarı eksik sınav: sınav günü listesi gibi anahtar sonradan tamamlanabilir; eksik sorular puanlanmaz (A sayılmaz)
  const eksikK = (ex.booklet ? (bookCount(ex) === 4 ? 'ABCD' : 'AB') : 'A').split('').map((L) => [L, Math.max(0, ex.n - (ex[`key${L}`] || '').length)]).filter(([, e]) => e > 0 && !ex.anket);
  pendingOf.anahtar = eksikK.length > 0;
  if (eksikK.length) parts.push(`Cevap anahtarı eksik (${eksikK.map(([L, e]) => `${ex.booklet ? L + ': ' : ''}${e} soru`).join(', ')}): bu sorular puanlanmıyor. Sınavlar sekmesinde anahtarı tamamlayın; sonuçlar kendiliğinden yeniden hesaplanır.`);
  if (u.length) parts.push(`${u.length} sonuç öğrenci listesinde olmayan bir numaraya yazılmış${ue ? ` (${ue} kâğıdın numarası okunamadı, "?" ile başlayan geçici numarayla saklandı)` : ''}; "Düzelt" ile doğru öğrenciye taşıyın.${ot ? ` ${ot} numarasız kâğıt, başka bir numarasız kâğıtla aynı cevaplara sahip: aynı kâğıt iki kez okunmuş olabilir, kâğıtlara bakıp fazlasını silin. Kendiliğinden birleştirilmez, çünkü tam puan alan iki öğrencinin kâğıdı da aynı olur.` : ''}`);
  $('rs-warn-text').textContent = parts.join(' '); box.hidden = !parts.length;
  $('rs-accept').hidden = !k.length;
  $('rs-accept-cift').hidden = !k.some((r) => (r.kontrolCift || 0) > 0);
}
/** Karne ve veli bağlantısından önce: bekleyen kontrol varsa ilk basışta uyarır, ikinci basışta devam eder. */
function publishOk(ex) {
  // onay, o anda gösterilen sorunlar içindir: sonradan yeni bir sorun çıkarsa yeniden sorulur
  const imza = JSON.stringify(pendingOf);
  if (pendingOf.exId !== ex.id || (!pendingOf.kontrol && !pendingOf.kayitsiz && !pendingOf.anahtar && !pendingOf.yazili) || publishAck === imza) return true;
  publishAck = imza;
  showError($('kp-error'), `Bu sınavda ${[pendingOf.anahtar && 'cevap anahtarı eksik', pendingOf.kontrol && `${pendingOf.kontrol} kâğıt kontrol bekliyor`, pendingOf.kayitsiz && `${pendingOf.kayitsiz} sonuç kayıtsız numarada`, pendingOf.yazili && `${pendingOf.yazili} öğrencinin yazılı puanı eksik`].filter(Boolean).join(', ')}. Yanlış sonuç veliye gitmesin diye önce bunları düzeltin. Yine de devam etmek için düğmeye bir kez daha basın.`);
  return false;
}
$('rs-accept').addEventListener('click', async () => {
  const ex = curResExam(); if (!ex) return;
  try {
    // Toplu kabul yalnızca soluk/silinti şüphelerini kapatır. Çift işaretli sorular ve kitapçık şüphesi tek tek karar ister:
    // kâğıt hâlâ okuma ekranındaysa orada açık kalır, değilse sonuçta "kontrol bekliyor" olarak durur.
    const list = (await DB.byExam(ex.id)).filter((r) => r.kontrol > 0), now = new Date().toISOString();
    let kalan = 0;
    // karara bağlanmamış çift işaret sayısı kâğıt kaydedilirken saklanır (eski kayıtlarda yoksa çift sayılmaz:
    // daha önce verilmiş kararlar yeniden açılmasın). Kabul edilen soru sayısı karnede "doğrulanmadı" diye görünür.
    const upd = list.map((r) => { const cift = Math.min(r.kontrol, r.kontrolCift || 0); kalan += cift ? 1 : 0; return { ...r, kontrol: cift, kontrolCift: cift, dogrulanmadi: (r.dogrulanmadi || 0) + (r.kontrol - cift), kabul: now }; });
    await DB.putMany('sonuc', upd);
    // okuma ekranındaki kâğıtlarda da kabul işlenir; kabul edilen soru sayısı kâğıtla birlikte taşınır (yeniden kayıtta kaybolmaz)
    for (const s of session) if (list.some((r) => r.id === s.resultId)) { let k = 0; for (const a of s.answers) if (a.st === 'supheli') { a.st = 'elle'; k++; } s.dogrulanmadi = (s.dogrulanmadi || 0) + k; }
    status(`${list.length - kalan} kâğıttaki soluk ya da silinmiş işaret şüphesi okunduğu gibi kabul edildi.${kalan ? ` ${kalan} kâğıtta çift işaretli soru kaldı: kâğıtlar okuma ekranındaysa orada karar verin, değilse kâğıda bakıp "Çift işaretleri geçersiz say" ile kapatın.` : ''}`); renderRead(); await renderResults();
  } catch (err) { fail(err); }
});
$('rs-accept-cift').addEventListener('click', async () => {
  const ex = curResExam(); if (!ex) return;
  if (!window.confirm('Çift işaretli sorular geçersiz (yanlış) sayılacak. Bunu kâğıtlara bakarak doğruladıysanız devam edin. Devam edilsin mi?')) return;
  try {
    const list = (await DB.byExam(ex.id)).filter((r) => (r.kontrolCift || 0) > 0);
    await DB.putMany('sonuc', list.map((r) => ({ ...r, kontrol: Math.max(0, r.kontrol - r.kontrolCift), kontrolCift: 0, ciftKarar: new Date().toISOString() })));
    status(`${list.length} kâğıttaki çift işaretli sorular geçersiz sayıldı.`); await renderResults();
  } catch (err) { fail(err); }
});
/** Sınava girmeyen öğrenciler (şube süzgeciyle). */
function renderAbsent(ex, all, sinif) {
  const seviye = otherLevels(students, all, sinif);
  const list = absentees(students, all, sinif).filter((s) => !seviye.has(gradeOf(s.sinif))).sort((a, b) => collator.compare(a.sinif || '', b.sinif || '') || collator.compare(a.ad, b.ad));
  lastAbsent = list;
  const box = $('rs-absent'), ul = $('rs-absent-list'); ul.textContent = '';
  box.hidden = !all.length || !list.length;
  $('rs-absent-note').textContent = seviye.size ? `Bu sınava hiç katılmayan sınıf düzeyleri listelenmedi: ${[...seviye].sort(collator.compare).map((x) => `${x}. sınıf`).join(', ')}. Görmek için üstteki Şube kutusundan şubeyi seçin.` : '';
  $('rs-absent-title').textContent = `Sınava girmeyenler (${list.length})`;
  for (const s of list.slice(0, 500)) ul.append(el('li', `${s.no} · ${s.ad}${s.sinif ? ' · ' + s.sinif : ''}`));
  if (list.length > 500) ul.append(el('li', `… ve ${list.length - 500} öğrenci daha (Excel'de tam liste var)`));
}
/** Sonuç satırının altında düzeltme formu: öğrenci ve kitapçık türü değiştirilir. */
async function editResult(ex, x, tr, span) {
  const next = tr.nextElementSibling; if (next && next.classList.contains('kp-edit')) { next.remove(); return; }
  const row = document.createElement('tr'), td = document.createElement('td'); row.className = 'kp-edit'; td.colSpan = span;
  const wrap = el('div', null, 'kp-inline'), f1 = el('div', null, 'ba-field kp-grow'), l1 = el('label', 'Öğrenci'), sel = el('select');
  sel.id = `rs-ed-no-${x.id}`; l1.htmlFor = sel.id;
  const known = students.some((s) => s.no === x.no);
  if (!known) sel.add(new Option(x.eslesmedi ? 'Numara okunamadı (öğrenci seçin)' : `${x.no} (kayıtlı değil)`, x.no));
  for (const s of students.slice().sort((a, b) => collator.compare(a.ad, b.ad))) sel.add(new Option(`${s.ad} (${s.no}${s.sinif ? ', ' + s.sinif : ''})`, s.no));
  sel.value = x.no; f1.append(l1, sel); wrap.append(f1);
  let bsel = null;
  if (ex.booklet) {
    const f2 = el('div', null, 'ba-field'), l2 = el('label', 'Kitapçık'); bsel = el('select'); bsel.id = `rs-ed-bk-${x.id}`; l2.htmlFor = bsel.id;
    bsel.add(new Option('–', '')); for (const L of (bookCount(ex) === 4 ? 'ABCD' : 'AB')) bsel.add(new Option(L, L));
    bsel.value = x.booklet || ''; f2.append(l2, bsel); wrap.append(f2);
    // öneri: cevaplar hangi kitapçığın anahtarıyla belirgin biçimde daha çok doğru veriyorsa (kitapçık boş ya da şüpheliyse)
    if (!x.booklet || (x.ev && x.ev.kitapcikUyari)) {
      const dogru = (bookCount(ex) === 4 ? 'ABCD' : 'AB').split('').map((L) => { const k = effKey(ex, L) || ''; let d = 0; for (let q = 0; q < k.length; q++) if (k[q] !== '-' && x.answers[q] === k[q]) d++; return [L, d]; }).sort((a, b) => b[1] - a[1]);
      if (dogru[0][1] >= Math.max(5, dogru[1][1] * 1.15)) wrap.append(el('p', `Öneri: ${dogru[0][0]} kitapçığı (${dogru[0][1]} doğru; ${dogru[1][0]} ile ${dogru[1][1]}). Kâğıda bakıp karar verin.`, 'kp-flag'));
    }
  }
  // kitapçık şüphesini kapatmak ayrı bir onaydır: yalnızca numara düzeltilirken şüphe kendiliğinden kapanmasın
  let onay = null;
  if (ex.booklet && x.ev && x.ev.kitapcikUyari) {
    const lb = el('label', null, 'kp-check'); onay = document.createElement('input'); onay.type = 'checkbox'; lb.append(onay, document.createTextNode(' Kâğıda baktım, kitapçık türü doğru')); wrap.append(lb);
  }
  let sOnay = null;
  if (sinavUyari(x)) {
    const lb = el('label', null, 'kp-check'); sOnay = document.createElement('input'); sOnay.type = 'checkbox'; lb.append(sOnay, document.createTextNode(' Kâğıda baktım, bu sınava ait')); wrap.append(lb);
  }
  const acts = el('div', null, 'ba-actions'), save = el('button', 'Kaydet', 'ba-btn ba-btn-primary'), cancel = el('button', 'Vazgeç', 'ba-btn');
  save.type = cancel.type = 'button'; acts.append(save, cancel); wrap.append(acts); td.append(wrap); pinDetail(td, tr); row.append(td); tr.after(row); sel.focus();
  cancel.addEventListener('click', () => row.remove());
  save.addEventListener('click', async () => {
    showError($('kp-error'), null);
    try {
      const rec = await DB.get('sonuc', x.id); if (!rec) { row.remove(); return; }
      const no = sel.value, clash = (await DB.byExam(ex.id)).find((r) => r.no === no && r.id !== rec.id);
      if (clash) { showError($('kp-error'), `${no} numaralı öğrencinin bu sınavda zaten bir sonucu var. Önce o sonucu silin ya da düzeltin.`); return; }
      // kitapçık şüphesi yalnızca kitapçık değiştirilince ya da "kitapçık türü doğru" kutusu işaretlenince kapanır
      const yeniBk = bsel ? bsel.value : rec.booklet, kitapcikOnay = !!rec.kitapcikOnay || (onay && onay.checked) || (bsel && yeniBk !== (rec.booklet || '') && !!yeniBk);
      const eslesmedi = !!rec.eslesmedi && no === rec.no;
      await DB.put('sonuc', { ...rec, no, eslesmedi, olasiTekrar: eslesmedi && rec.olasiTekrar ? true : undefined, booklet: yeniBk, kitapcikOnay, sinavOnay: rec.sinavOnay || (sOnay && sOnay.checked) || undefined, duzeltme: new Date().toISOString() });
      // okuma listesindeki kâğıt da aynı bilgiyi taşısın: sonraki kontrol kararı düzeltmeyi geri almaz
      for (const s of sessionOf(rec.id)) { if (!eslesmedi) { s.no = no; s.conflict = null; s.olasiTekrar = false; } if (bsel) s.booklet = yeniBk; s.kayit = { no, sNo: s.no || '', booklet: yeniBk || '', sBk: s.booklet || '' }; }
      status('Sonuç düzeltildi.'); await loadAll(); if (!$('p-sonuc').hidden) await renderResults();
    } catch (err) { fail(err); }
  });
}
$('rs-exam').addEventListener('change', () => { showError($('kp-error'), null); status(''); }); // önceki sınavın uyarısı ekranda kalmasın
['rs-exam', 'rs-sinif', 'rs-sort'].forEach((id) => $(id).addEventListener('change', () => renderResults().catch(fail)));
function resultAoa(ex, rows) {
  const secs = ex.sections || [];
  const head = ['Sıra', 'Şube Sırası', 'No', 'Ad Soyad', 'Sınıf', ...(ex.booklet ? ['Kitapçık'] : []), 'Doğru', 'Yanlış', 'Boş', 'Net', ...secs.flatMap((s) => [`${s.name} D`, `${s.name} Y`, `${s.name} B`, `${s.name} Net`]), ...(ex.scoreType ? ['Puan (yaklaşık)'] : []), 'Cevaplar'];
  const r2 = (v) => (v == null ? '' : Math.round(v * 100) / 100);
  // yazılı sorular tanımlıysa: soru puanları, test puanı ve toplam
  const yz = ex.yazili || [], yp = ex.yaziliPuan || {};
  const yHead = yz.length ? [...yz.map((q) => `${q.ad} (${String(q.max).replace('.', ',')})`), 'Yazılı toplam', `Test puanı (${String(testMaxOf(ex)).replace('.', ',')})`, 'Toplam puan'] : [];
  const yCells = (x) => { if (!yz.length) return []; const p = yp[x.no] || [], c = combined(ex, x.ev, p); return [...yz.map((_, i) => (p[i] == null ? '' : p[i])), c.eksik === yz.length ? 'girilmedi' : r2(c.yazili), r2(c.test), c.eksik ? 'yazılı puanı eksik' : r2(c.toplam)]; };
  head.splice(head.length - 1, 0, ...yHead);
  return [head, ...rows.map((x) => [x.sira || '', x.subeSira || '', x.eslesmedi ? 'numara okunamadı' : x.no, x.ad, x.sinif, ...(ex.booklet ? [x.booklet] : []), ...(x.ev.ok ? [x.ev.D, x.ev.Y, x.ev.B, r2(x.ev.net), ...x.ev.secs.flatMap((s) => [s.D, s.Y, s.B, r2(s.net)])] : new Array(4 + 4 * secs.length).fill('')), ...(ex.scoreType ? [r2(x.ev.puan)] : []), ...yCells(x), x.answers])];
}
$('rs-xlsx').addEventListener('click', () => {
  const ex = curResExam(); if (!ex || !lastRows.length || !publishOk(ex)) return;
  const extra = lastAbsent.length ? [['Girmeyenler', [['No', 'Ad Soyad', 'Sınıf', 'Veli Telefonu'], ...lastAbsent.map((s) => [s.no, s.ad, s.sinif || '', s.veliTel || ''])]]] : [];
  xlsxDownload(resultAoa(ex, lastRows), `sonuclar-${fileSafe(ex.ad)}.xlsx`, ex.ad, extra).catch(fail);
});
$('rs-csv').addEventListener('click', () => { const ex = curResExam(); if (ex && lastRows.length && publishOk(ex)) downloadBlob(new Blob([csvOf(resultAoa(ex, lastRows))], { type: 'text/csv' }), `sonuclar-${fileSafe(ex.ad)}.csv`); });

/* kurum yazılımına dosya: sütun düzeni, kayıtlı düzenler ve indirme aktarim-ui.js'te */
const aktarimUi = initAktarim({ status, fail, fileSafe, publishOk, exam: () => curResExam(), rows: () => lastRows, students: () => students });

/** Karne verisi: şube ve kurum ortalamaları, gelişim, zayıf kazanımlar. */
async function reportItems(ex, rows, all) {
  const avgK = averages(all), avgS = new Map();
  for (const x of all) if (!avgS.has(x.sinif)) avgS.set(x.sinif, averages(all.filter((y) => y.sinif === x.sinif)));
  const outcomes = outcomeAnalysis(ex, all);
  const others = [];
  for (const e2 of exams) if (e2.id !== ex.id && examType(e2) === examType(ex) && (e2.tarih || '') <= (ex.tarih || '9999')) others.push({ exam: e2, rows: await examRows(e2) });
  others.push({ exam: ex, rows: all });
  const scoreName = ex.scoreType ? SCORE_TYPES[ex.scoreType].ad : '';
  return rows.filter((x) => x.ev.ok).map((row) => {
    // kâğıdı kazanım analizine girmeyen öğrencide (elle girilmiş B/C/D anahtarı) "zayıf kazanım yok" denmez; analiz yapılamadığı yazılır.
    // Tek soruluk kazanımdan "tekrar edin" sonucu çıkarılmaz.
    const analizde = outcomes.some((o) => o.ogrenci.has(row.no));
    const weak = analizde ? outcomes.filter((o) => o.gecerli >= 3 && o.ogrenci.has(row.no)).map((o) => ({ kod: `${o.kod} (${o.gecerli} soru)`, oran: o.ogrenci.get(row.no) })).filter((w) => w.oran < 0.75).sort((a, b) => a.oran - b.oran) : [];
    const data = reportData({ kurum: kurum.ad, exam: ex, row, avgSube: avgS.get(row.sinif), avgKurum: avgK, progress: progressOf(row.no, others), weak, scoreName, cevaplar: kurum.karneCevap !== false });
    if (outcomes.length && !analizde) data.zx = 1;
    if ((ex.yazili || []).length) { const c = combined(ex, row.ev, (ex.yaziliPuan || {})[row.no] || []), r2 = (v) => Math.round(v * 100) / 100, tot = testMaxOf(ex) + ex.yazili.reduce((t, q) => t + q.max, 0); data.y = [r2(c.yazili ?? 0), c.eksik ? null : r2(c.toplam), r2(tot), c.eksik]; }
    return { data, link: parentLink(data), row };
  });
}
async function downloadReports(ex, rows, all) {
  if (!rows.some((x) => x.ev.ok)) { showError($('kp-error'), 'Karne için anahtarla puanlanmış sonuç gerekiyor.'); return; }
  const b = $('rs-karne'); b.disabled = true;
  try {
    const items = await reportItems(ex, rows, all);
    const pdf = await reportsPdf(items, { logo: kurum.logo }, (i, n) => status(`Karneler hazırlanıyor: ${i} / ${n}`));
    downloadBlob(pdf, rows.length === 1 ? `karne-${fileSafe(ex.ad)}-${rows[0].no}.pdf` : `karneler-${fileSafe(ex.ad)}${$('rs-sinif').value ? '-' + fileSafe($('rs-sinif').value) : ''}.pdf`);
    status(`${items.length} karne hazırlandı.`);
  } finally { b.disabled = false; }
}
$('rs-karne').addEventListener('click', async () => { const ex = curResExam(); if (!ex || !publishOk(ex)) return; downloadReports(ex, lastRows, await examRows(ex)).catch(fail); });
$('rs-links').addEventListener('click', async () => {
  const ex = curResExam(); if (!ex || !publishOk(ex)) return;
  try {
    const items = await reportItems(ex, lastRows, await examRows(ex)), tb = $('rs-links-rows'); tb.textContent = '';
    for (const it of items) {
      const td = el('td'), copy = el('button', 'Kopyala', 'kp-link'), open = el('a', 'Aç'); copy.type = 'button';
      open.href = it.link; open.target = '_blank'; open.rel = 'noopener noreferrer';
      copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(it.link); copy.textContent = 'Kopyalandı'; } catch { copy.textContent = 'Kopyalanamadı'; } setTimeout(() => { copy.textContent = 'Kopyala'; }, 1500); });
      td.append(copy, document.createTextNode(' · '), open);
      const tel = smsPhone(it.row.veliTel);
      // WhatsApp: bağlantı wa.me adresine metin olarak konmaz (adresin sorgu kısmı WhatsApp'ın sunucusuna gider ve karne
      // verisini taşırdı). Bağlantı panoya kopyalanır, yalnızca veliyle sohbet açılır; mesaj uçtan uca şifreli gönderilir.
      if (tel) {
        // Safari, bekleme (await) sonrasında açılan pencereyi engeller: sohbet bağlantıyla (a) açılır, panoya yazma aynı
        // tıklamada beklemeden başlatılır
        const wa = el('a', 'WhatsApp ile gönder', 'kp-link'); wa.href = `https://wa.me/${tel}`; wa.target = '_blank'; wa.rel = 'noopener noreferrer';
        wa.addEventListener('click', () => {
          const p = navigator.clipboard ? navigator.clipboard.writeText(`${it.row.ad || it.row.no} – ${ex.ad} sonucu: ${it.link}`) : Promise.reject(new Error('pano yok'));
          p.then(() => status('Bağlantı kopyalandı. Açılan WhatsApp sohbetine yapıştırıp gönderin.'), () => showError($('kp-error'), 'Bağlantı panoya kopyalanamadı. WhatsApp sohbetine "Kopyala" düğmesiyle aldığınız bağlantıyı yapıştırın.'));
        });
        td.append(document.createTextNode(' · '), wa);
      }
      tb.append(trOf([`${it.row.ad || it.row.no}${it.row.sinif ? ' · ' + it.row.sinif : ''}`, td]));
    }
    $('rs-links-box').hidden = false;
  } catch (err) { fail(err); }
});

/* toplu SMS listesi: telefon + kişiye özel mesaj (bağlantı dahil). Dosya bilgisayarda hazırlanır, gönderim kurumun SMS firmasından yapılır. */
// varsayılan SMS sonuç ve bağlantı içermez: SMS firması mesajı açık metin görür. Kurum, SMS firmasıyla sözleşmesi
// varsa şablona {net}, {sira}, {baglanti} alanlarını kendisi ekleyebilir.
const SMS_DEFAULT = '{ad} – {sinav} sonucu açıklandı. Karnenizi kurumumuzdan ya da WhatsApp ile iletilen bağlantıdan görebilirsiniz.';
$('rs-sms-tpl').value = localStorage.getItem('optik-sms-tpl') || SMS_DEFAULT;
$('rs-sms-tpl').addEventListener('change', () => { try { localStorage.setItem('optik-sms-tpl', $('rs-sms-tpl').value); } catch { /* depolama kapalı */ } });
async function smsRows() {
  const ex = curResExam(); if (!ex) return null;
  const items = await reportItems(ex, lastRows, await examRows(ex)), tpl = $('rs-sms-tpl').value || SMS_DEFAULT, out = [];
  let skip = 0;
  for (const it of items) {
    const tel = smsPhone(it.row.veliTel); if (!tel) { skip++; continue; }
    const x = it.row, v = { ad: x.ad || x.no, no: x.no, sinif: x.sinif, sinav: ex.ad, net: fmt(x.ev.net), puan: x.ev.puan == null ? '' : fmt(x.ev.puan), sira: x.sira, n: x.kurumN, baglanti: it.link };
    out.push([tel, fillTemplate(tpl, v), x.no, x.ad]);
  }
  const avg = out.length ? Math.round(out.reduce((t, r) => t + r[1].length, 0) / out.length) : 0;
  $('rs-sms-info').textContent = `${out.length} veli listeye alındı${skip ? `, ${skip} öğrencinin geçerli veli telefonu yok` : ''}. Ortalama mesaj ${avg} karakter${avg > 160 ? ' (birden çok SMS sayılabilir; bağlantı uzun olduğu için normaldir)' : ''}.`;
  return { ex, rows: out };
}
$('rs-sms-xlsx').addEventListener('click', async () => {
  const ex = curResExam(); if (!ex || !publishOk(ex)) return;
  try { const r = await smsRows(); if (r && r.rows.length) await xlsxDownload([['Telefon', 'Mesaj', 'No', 'Ad Soyad'], ...r.rows], `sms-${fileSafe(ex.ad)}.xlsx`, 'SMS'); } catch (err) { fail(err); }
});
$('rs-sms-csv').addEventListener('click', async () => {
  const ex = curResExam(); if (!ex || !publishOk(ex)) return;
  try { const r = await smsRows(); if (r && r.rows.length) downloadBlob(new Blob([csvOf([['Telefon', 'Mesaj', 'No', 'Ad Soyad'], ...r.rows])], { type: 'text/csv' }), `sms-${fileSafe(ex.ad)}.csv`); } catch (err) { fail(err); }
});

/* ---------- analiz ---------- */
async function renderAnalysis() {
  const tur = ++anTur;
  const ex = exams.find((x) => String(x.id) === $('an-exam').value);
  for (const id of ['an-avg-head', 'an-avg-rows', 'an-item-head', 'an-item-rows', 'an-out-rows', 'an-progress', 'an-test-stats']) $(id).textContent = '';
  $('p-analiz').classList.toggle('kp-sinavsiz', !ex); // sınav yokken boş başlıklar yerine yalnız öğrenciye ait bölümler görünür
  if (!ex) return;
  const all = await examRows(ex), secs = ex.sections || []; if (tur !== anTur) return;
  // şube ortalamaları
  for (const c of ['Şube', 'Öğrenci', 'Ortalama net', ...secs.map((s) => s.name), ...(ex.scoreType ? ['Ortalama puan'] : [])]) $('an-avg-head').append(el('th', c, c === 'Şube' ? '' : 'n'));
  const groups = [...new Set(all.map((x) => x.sinif))].sort(collator.compare);
  const kurumAv = averages(all);
  for (const g of [...groups, null]) {
    const av = g === null ? kurumAv : averages(all.filter((x) => x.sinif === g));
    const tr = trOf([g === null ? 'Kurum geneli' : g || '(şubesiz)', tdN(av.n), tdN(av.n ? fmt(av.net) : '–'), ...av.secs.map((v, i) => { const c = tdN(fmt(v)); if (g !== null && v < kurumAv.secs[i]) c.classList.add('kp-low'); return c; }), ...(ex.scoreType ? [tdN(fmt(av.puan))] : [])]);
    if (g === null) tr.style.fontWeight = '600';
    $('an-avg-rows').append(tr);
  }
  // şubelerin gelişimi: seçili sınavla aynı türdeki sınavlar
  showClassTrend(examType(ex), exams.filter((x) => examType(x) === examType(ex)), examRows).catch(fail);
  // soru analizi
  const items = itemAnalysis(ex, all);
  const azKagit = items.length && (items[0].n || 0) < 30;
  $('an-item-note').textContent = items.length ? `${items[0].n || 0} kâğıda göre.${azKagit ? ' Kâğıt sayısı 30\'un altında: ayırt edicilik ve korelasyon güvenilir değil, bunlara dayanan notlar gösterilmiyor; anahtar hatası uyarısı yine verilir.' : ''}${ex.booklet ? (ex.sira ? ' Kitapçıklar panelde hazırlandığı için bütün kitapçıklar A sırasına çevrilerek birlikte değerlendirilir.' : ' Kitapçıklı sınavda yalnızca A kitapçığı kâğıtları değerlendirilir.') : ''} Ayırt edicilik 0,20'nin altındaki sorular ve bir yanlış şıkkı doğru şıktan anlamlı biçimde çok seçilen sorular (binom testi) işaretlenir.` : 'Analiz için anahtarla puanlanmış sonuç gerekiyor.';
  const ts = testStats(ex, all), f2 = (v) => v.toFixed(2).replace('.', ',');
  $('an-test-stats').textContent = ts.kr20 == null ? (items.length ? 'Güvenirlik hesabı için en az 5 kâğıt ve 5 soru gerekiyor.' : '') : `Güvenirlik (KR-20): ${f2(ts.kr20)}, ${ts.yorum}. Ortalama ${fmt(ts.ort)} doğru, standart sapma ${fmt(ts.ss)}. %95 güven aralığı ${f2(ts.ga[0])}–${f2(ts.ga[1])} (Feldt). Ölçme hatası ±${fmt(ts.sem)} soru: iki öğrencinin doğru sayısı arasındaki fark ${fmt(ts.fark)}'den küçükse aralarında anlamlı fark olduğu söylenemez.${ts.dersler.some((x) => x.kr20 != null) ? ` Ders başına KR-20: ${ts.dersler.filter((x) => x.kr20 != null).map((x) => `${x.ad} ${f2(x.kr20)}`).join(', ')}.` : ''}${(ex.sections || []).length > 1 ? ' Sınav birden çok testten oluştuğu için tek KR-20 güvenirliği olduğundan düşük gösterebilir; testleri ayrı değerlendirin.' : ''}${ts.kr20 < 0.7 ? ' Güvenirlik düşük: soru sayısı az, sorular birbirinden çok farklı konularda ya da bazı sorularda anahtar hatası olabilir.' : ''}`;
  const L = O.LET.slice(0, ex.choices).split('');
  for (const c of ['Soru', 'Ders', 'Anahtar', 'Doğru oranı', ...L, 'Boş', 'Ayırt edicilik', 'Nokta çift serili', 'Çeldirici (üst−alt)', 'Not']) $('an-item-head').append(el('th', c, /Soru|oranı|^[A-E]$|Boş|Ayırt|serili/.test(c) ? 'n' : ''));
  for (const it of items) {
    const sec = secs.find((s) => it.q + 1 >= s.from && it.q + 1 <= s.to);
    if (it.iptal) { $('an-item-rows').append(trOf([tdN(it.q + 1), sec ? sec.name : '', el('td', 'iptal', 'kp-muted'), ...new Array(L.length + 6).fill('')])); continue; }
    const maxWrong = Math.max(...L.filter((ch) => ch !== it.key).map((ch) => it.dagilim[ch] || 0));
    const notes = []; if (!azKagit && it.ayirt < 0.2) notes.push('gözden geçirin');
    const islevsiz = Object.entries(it.celdirici || {}).filter(([, c]) => c.islevsiz).map(([ch]) => ch);
    if (!azKagit && islevsiz.length) notes.push(`işlevsiz çeldirici (%5'ten az seçilen): ${islevsiz.join(', ')}`);
    // anahtar hatası her kâğıt sayısında aranır, ama küçük sınıfta rastlantıya karşı binom testiyle: en çok seçilen yanlış
    // şık, doğru şıktan tek yanlı p < 0,02 düzeyinde fazla seçilmişse (iki şıkkı seçenler arasında eşit olasılık varsayımı)
    const wCh = L.filter((ch) => ch !== it.key).find((ch) => (it.dagilim[ch] || 0) === maxWrong), cK = it.dagilim[it.key] || 0;
    // iki kademe: p < 0,01 "anahtarı kontrol edin"; 0,01–0,05 arası ve anahtarı en çok 2 kişi seçmişse "anahtara bakın".
    // (En çok seçilen yanlış şık alındığı için p biraz iyimserdir; ikinci kademe küçük sınıftaki açık durumları da yakalar.)
    const pK = maxWrong > cK ? binomUst(maxWrong, maxWrong + cK) : 1, anahtarSupheli = pK < 0.01, anahtarBak = !anahtarSupheli && pK < 0.05 && cK <= 2;
    if (anahtarBak) notes.push(`anahtara bakmakta yarar var (${wCh} şıkkı ${maxWrong}, anahtar ${cK} kez seçilmiş)`);
    if (anahtarSupheli || (!azKagit && ((it.rpb != null && it.rpb < 0) || it.ustCeldirici))) notes.push(it.ustCeldirici ? `anahtarı kontrol edin (başarılı öğrenciler ${it.ustCeldirici} seçmiş)` : anahtarSupheli ? `anahtarı kontrol edin (${wCh} şıkkı ${maxWrong}, anahtar ${cK} kez seçilmiş)` : 'anahtarı kontrol edin');
    $('an-item-rows').append(trOf([tdN(it.q + 1), sec ? sec.name : '', it.key, tdN(pct(it.dogru)), ...L.map((ch) => { const c = tdN(it.dagilim[ch] || 0); if (ch === it.key) c.style.fontWeight = '700'; return c; }), tdN(it.dagilim.bos), tdN(it.ayirt.toFixed(2).replace('.', ',')), tdN(it.rpb == null ? '–' : it.rpb.toFixed(2).replace('.', ',')), el('td', Object.entries(it.celdirici || {}).map(([ch, c]) => `${ch} ${c.fark >= 0 ? '+' : '−'}${Math.abs(c.fark).toFixed(2).replace('.', ',')}`).join(' '), 'kp-mono'), el('td', [it.zorluk, ...notes].join(' · '), notes.length ? 'kp-flag kp-wrap' : 'kp-wrap')]));
  }
  // kazanım
  const outs = outcomeAnalysis(ex, all);
  $('an-out-note').textContent = outs.length ? 'En zayıf kazanım en üstte.' : 'Bu sınavda kazanım tanımlanmamış. Sınavlar sekmesinde "Kazanımlar" kutusuna yazabilirsiniz.';
  for (const o of outs) { const c = tdN(pct(o.basari)); if (o.basari < 0.5) c.classList.add('kp-low'); $('an-out-rows').append(trOf([el('td', o.kod, 'kp-wrap'), ranges(o.sorular.map((q) => q + 1)), c])); }
  // gelişim seçimi
  const sel = $('an-student'), cur = sel.value; sel.length = 0; sel.add(new Option('Öğrenci seçin', ''));
  for (const x of all.filter((r) => r.ev.ok).sort((a, b) => collator.compare(a.ad || a.no, b.ad || b.no))) sel.add(new Option(`${x.ad || 'kayıtsız'} (${x.no})`, x.no));
  sel.value = [...sel.options].some((o) => o.value === cur) ? cur : '';
  if (sel.value) renderProgress(sel.value);
}
async function renderProgress(no) {
  const box = $('an-progress'); box.textContent = ''; if (!no) return;
  const tur = ++prTur, er = []; for (const e2 of exams) er.push({ exam: e2, rows: await examRows(e2) });
  if (tur !== prTur) return;
  const pr = progressOf(no, er);
  if (!pr.length) { box.append(el('p', 'Bu öğrencinin puanlanmış sonucu yok.', 'kp-muted')); return; }
  // grafik yalnızca bir tür sınavı gösterir (TYT ile AYT aynı çizgide birleşmez): seçili sınavın türü, öğrenci ona girmediyse son girdiği tür
  const sinav = exams.find((x) => String(x.id) === $('an-exam').value), tip = sinav && pr.some((p) => p.examId === sinav.id) ? examType(sinav) : pr[pr.length - 1].tip;
  box.append(studentCharts(students.find((s) => s.no === no) || { no }, er, tip));
  if (pr.some((p) => p.tip !== tip)) box.append(el('p', 'Grafiklerde yalnızca aynı türdeki sınavlar var; öteki türler aşağıdaki tabloda.', 'kp-muted'));
  const t = el('table', null, 'kp-table'), hr = t.createTHead().insertRow();
  for (const c of ['Sınav', 'Tarih', 'Net', 'Fark', 'Puan', 'Kurum sırası']) hr.append(el('th', c, c === 'Sınav' || c === 'Tarih' ? '' : 'n'));
  const tb = t.createTBody();
  pr.forEach((p, i) => { const once = pr.slice(0, i).reverse().find((q) => q.tip === p.tip), d = once ? p.net - once.net : null, // fark, aynı türden önceki sınava göredir
    dc = tdN(d == null ? '–' : (d > 0 ? '+' : '') + fmt(d)); if (d != null && d < 0) dc.classList.add('kp-low'); tb.append(trOf([p.ad, p.tarih ? new Date(p.tarih).toLocaleDateString('tr-TR') : '', tdN(fmt(p.net)), dc, tdN(fmt(p.puan)), tdN(p.sira ? `${p.sira}/${p.kurumN}` : '–')])); });
  const w = el('div', null, 'kp-tablewrap'); w.append(t); box.append(w);
}
$('an-exam').addEventListener('change', () => renderAnalysis().catch(fail));
$('an-student').addEventListener('change', () => renderProgress($('an-student').value).catch(fail));

/* ---------- içe aktar (cihaz TXT/DAT) ---------- */
let datText = '';
const imExam = () => exams.find((x) => String(x.id) === $('im-exam').value) || null;
function imPreview() {
  const ex = imExam(), tb = $('im-rows'); tb.textContent = ''; if (!ex || !datText) { $('im-def-info').textContent = datText ? '' : 'Önce TXT ya da DAT dosyasını seçin.'; return null; }
  const def = fieldsFromDef($('im-def').value);
  if (!def.fields.length) { $('im-def-info').textContent = def.errors.join(' ') || 'Alan tanımı boş. FMT dosyasını seçin, elle yazın ya da "Dosyadan tahmin et"e basın.'; return null; }
  const res = parseDat(datText, def.fields, ex.n);
  $('im-def-info').textContent = `${res.list.length} satır çözüldü.${res.errors.length ? ` ${res.errors.length} satır atlandı: ${res.errors.slice(0, 3).join(' ')}${res.errors.length > 3 ? ' …' : ''}` : ''} ${def.errors.join(' ')}`;
  for (const r of res.list.slice(0, 8)) tb.append(trOf([tdN(r.no), r.ad, r.booklet || '–', el('td', r.answers.replace(/ /g, '·'), 'n')]));
  return res;
}
$('im-file').addEventListener('change', async () => {
  const f = $('im-file').files[0]; $('im-file').value = ''; if (!f) return;
  let t = await f.text(); if (t.includes('\uFFFD')) t = new TextDecoder('windows-1254').decode(await f.arrayBuffer());
  datText = t; if (!$('im-def').value.trim()) guess(); else imPreview();
});
$('im-fmt').addEventListener('change', async () => {
  const f = $('im-fmt').files[0]; $('im-fmt').value = ''; if (!f) return;
  let t = await f.text(); if (t.includes('\uFFFD')) t = new TextDecoder('windows-1254').decode(await f.arrayBuffer());
  const def = fieldsFromDef(t);
  if (!def.fields.length) { showError($('kp-error'), 'FMT dosyasında başlangıç ve uzunluk içeren alan satırı bulunamadı. Alanları elle yazın ya da dosyadan tahmin ettirin.'); return; }
  $('im-def').value = def.fields.map((x) => `${x.name} ${x.start} ${x.len}`).join('\n'); imPreview();
});
function guess() {
  const g = guessFields(datText.split(/\r?\n/).slice(0, 200), (imExam() || {}).n);
  if (!g.length) { $('im-def-info').textContent = 'Dosyadan alan tahmin edilemedi; alanları elle yazın.'; return; }
  $('im-def').value = g.map((x) => `${x.name} ${x.start} ${x.len}`).join('\n'); imPreview();
}
$('im-guess').addEventListener('click', () => { if (datText) guess(); else $('im-def-info').textContent = 'Önce TXT ya da DAT dosyasını seçin.'; });
$('im-def').addEventListener('input', imPreview);
$('im-exam').addEventListener('change', imPreview);
$('im-run').addEventListener('click', async () => {
  const ex = imExam(), res = imPreview(); if (!ex || !res || !res.list.length) return;
  try {
    const old = new Map((await DB.byExam(ex.id)).map((r) => [r.no, r]));
    // aynı numara dosyada iki kez geçerse ilk satır alınır, öteki bildirilir
    const list = [], seen = new Set(), rep = new Set();
    for (const r of res.list) { const no = matchNo(r.no, students); if (seen.has(no)) { rep.add(no); continue; } seen.add(no); list.push({ ...r, no }); }
    // dosya, okunmuş kâğıtların sonucunu sormadan silmesin: cevapları değişecek öğrenciler bildirilir
    const degis = list.filter((r) => old.has(r.no) && (old.get(r.no).answers.trimEnd() !== r.answers.trimEnd() || (old.get(r.no).booklet || '') !== (r.booklet || '')));
    if (degis.length && !window.confirm(`${degis.length} öğrencinin bu sınavda kayıtlı sonucu dosyadakinden farklı: ${degis.slice(0, 8).map((r) => r.no).join(', ')}${degis.length > 8 ? ' …' : ''}.\n\nTamam: kayıtlı sonuçların yerine dosyadakiler yazılır.\nİptal: hiçbir şey aktarılmaz.`)) { status('Aktarılmadı; kayıtlı sonuçlar değişmedi.'); return; }
    const yeni = list.filter((r) => !old.has(r.no)).length;
    if (yeni > E.remaining()) { showError($('kp-error'), E.remaining() ? `Dosyada ${yeni} yeni sonuç var, deneme hakkınız ${E.remaining()} kâğıt. Hiçbir şey aktarılmadı; tamamını aktarmak için kurum lisansı gerekir.` : E.limitMessage()); return; }
    const known = new Set(students.map((s) => s.no));
    await DB.putMany('sonuc', list.map((r) => {
      // yeniden aktarılan sonuçta eski kâğıdın görüntüsü, kontrol durumu ve onayları kalmaz
      const e = old.get(r.no); if (e) for (const s of sessionOf(e.id)) s.silindi = true;
      return { ...(e ? { id: e.id } : {}), sinavId: ex.id, no: r.no, booklet: r.booklet, answers: r.answers, kontrol: 0, kaynak: 'cihaz dosyası', tarih: new Date().toISOString() };
    }));
    // dosyada ad varsa ve öğrenci kayıtlı değilse listeye eklenir
    E.countSheets(yeni);
    const fresh = list.filter((r) => r.ad && !known.has(r.no) && r.no.length <= 6).map((r) => ({ no: r.no, ad: r.ad, sinif: r.sinif || '', veliTel: '' }));
    const add = fresh.slice(0, E.studentRoom(students)), over = fresh.length - add.length;
    if (add.length) await DB.putMany('ogrenci', add);
    status(`${list.length} sonuç "${ex.ad}" sınavına aktarıldı${add.length ? `, ${add.length} yeni öğrenci listeye eklendi` : ''}.${rep.size ? ` Dosyada birden çok kez geçen numaralar (ilk satırları alındı, kontrol edin): ${[...rep].slice(0, 10).join(', ')}${rep.size > 10 ? ' …' : ''}.` : ''}${over ? ` ${over} öğrenci listeye eklenmedi: ${E.studentMessage()}` : ''}`);
    await loadAll();
  } catch (err) { fail(err); }
});

/* ---------- kurum ve yedek ---------- */
function renderKurum() {
  $('ku-ad').value = kurum.ad || ''; $('ku-cevap').checked = kurum.karneCevap !== false; $('ku-logo-img').hidden = $('ku-logo-del').hidden = !kurum.logo; if (kurum.logo) $('ku-logo-img').src = kurum.logo;
  // saklama süresi hatırlatması: sınav tarihi 13 aydan eskiyse (eğitim yılı sonu + 1 yıl önerisi) arşivleyip silmeyi önerir
  const eskiSinav = exams.filter((x) => x.tarih && Date.parse(x.tarih) < Date.now() - 395 * 864e5).length;
  const yedek = (kurum.sonYedek ? `Elle indirilen son yedek: ${new Date(kurum.sonYedek).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}.` : 'Henüz elle yedek indirilmedi.')
    + (eskiSinav ? ` ${eskiSinav} sınav 13 aydan eski: saklama süreniz dolduysa "Yıl devri" bölümünden arşivleyip panelden kaldırın.` : '');
  if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then((e) => navigator.storage.persisted().then((p) => { $('ku-storage').textContent = `${yedek} Kullanılan alan yaklaşık ${(e.usage / 1048576).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} MB.${p ? ' Kalıcı depolama açık.' : ''}`; })).catch(() => {}); else $('ku-storage').textContent = yedek;
  renderLicense();
  bridgeStatus().then((s) => { $('ku-bridge').textContent = s ? (s.eslesik ? `Köprü çalışıyor (sürüm ${s.surum}). Bağlı cihaz: ${(s.cihazlar || []).map((c) => c.ad).join(', ') || 'yok'}.` : `Köprü çalışıyor (sürüm ${s.surum}). Bu sayfa henüz eşleşmedi; Okuma sekmesinde "Tarayıcıdan tara"ya basınca köprü izin soracak.`) : 'Köprü bu bilgisayarda çalışmıyor. Windows için 4D1A Tarama Köprüsü kurulduğunda Okuma sekmesindeki "Tarayıcıdan tara" düğmesi cihazı doğrudan çalıştırır.'; });
}
/* lisans: imza bu bilgisayarda doğrulanır; sınırların tamamı erisim.js'te. Var olan veri hiçbir zaman kilitlenmez. */
function renderLicense() {
  const v = E.license(), box = $('ku-lic'); $('ku-lic-del').hidden = !E.licenseCode();
  const free = !E.limitActive() ? 'Beta süresince kullanım sınırı uygulanmıyor.' : E.remaining() ? `Ücretsiz deneme: ${E.TRIAL_SHEETS} kâğıttan ${E.remaining()} kâğıt hakkınız kaldı.` : `${E.TRIAL_SHEETS} kâğıtlık ücretsiz deneme bitti.`;
  if (!v) { box.textContent = `Lisans yok. ${free}`; return; }
  if (!v.ok) { box.textContent = `${v.mesaj} ${free}`; return; }
  const n = E.activeStudents(students); let t = `Lisanslı: ${v.mesaj}.`;
  if (v.kalanGun <= 30) t += ` Süre bitimine ${v.kalanGun} gün kaldı; yenilemek için 4D1A ile iletişime geçin.`;
  if (v.data.ogrenci && n > v.data.ogrenci) t += ` Kayıtlı öğrenci sayısı (${n}) lisanstaki sınırı (${v.data.ogrenci}) aşıyor; yeni öğrenci eklenemez.`;
  box.textContent = t;
}
window.addEventListener('optik-erisim', renderLicense);
$('ku-lic-form').addEventListener('submit', async (e) => {
  e.preventDefault(); showError($('kp-error'), null); $('ku-lic-open').disabled = true;
  try { const v = await E.openLicense($('ku-lic-code').value.trim()); $('ku-lic-code').value = ''; status(`Lisans açıldı: ${v.data.kurum}.`); } catch (err) { fail(err); }
  $('ku-lic-open').disabled = false;
});
$('ku-lic-del').addEventListener('click', async () => {
  if (!armed($('ku-lic-del'), 'Lisans bırakılsın mı? Evet')) return;
  try { await E.dropLicense(); status('Lisans bu bilgisayardan kaldırıldı; başka bir bilgisayarda kullanılabilir.'); } catch (err) { fail(new Error(`Lisans bırakılamadı: ${err.message}`)); }
});
function showLicense() { selectTab($('tab-kurum')); $('ku-lic').scrollIntoView({ block: 'center' }); $('ku-lic-code').focus(); }
E.mountTrialBox($('kp-trial'), showLicense);
// "#lisans" (tek sınav sayfasındaki bağlantı) ya da kuruma gönderilen "#lisans=KOD": kod alana yazılır, düğmeye kurum basar
const licHash = /^#lisans(?:=([\w-]+))?$/.exec(location.hash);
if (licHash) { showLicense(); window.addEventListener('load', showLicense, { once: true }); if (licHash[1]) { $('ku-lic-code').value = licHash[1]; history.replaceState(null, '', '#lisans'); } }
E.loadLicense().catch(fail);
async function logoData(file) {
  const bmp = await createImageBitmap(file), s = Math.min(1, 400 / Math.max(bmp.width, bmp.height)), c = makeCanvas(Math.round(bmp.width * s), Math.round(bmp.height * s));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); return c.toDataURL('image/png');
}
$('ku-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try { const f = $('ku-logo').files[0]; if (f) kurum.logo = await logoData(f); kurum.ad = $('ku-ad').value.trim(); kurum.karneCevap = $('ku-cevap').checked; await DB.put('ayar', kurum); $('ku-logo').value = ''; renderKurum(); status('Kurum bilgisi kaydedildi.'); } catch (err) { fail(new Error('Logo okunamadı; PNG ya da JPG seçin.')); }
});
$('ku-logo-del').addEventListener('click', async () => { kurum.logo = ''; await DB.put('ayar', kurum); renderKurum(); });
$('ku-backup').addEventListener('click', async () => {
  try {
    // parolalı yedek: AES-GCM (WebCrypto), anahtar paroladan PBKDF2 ile türetilir. Parola boş bırakılırsa düz yedek.
    const pw = await askPassword({ title: 'Yedeği şifrele', text: 'Yedek dosyası öğrenci bilgileri içerir. Parola yazarsanız dosya şifrelenir (en az 8 karakter); parolayı unutursanız yedek açılamaz, bir yere not edin. Parolasız yedek için alanları boş bırakıp Tamam\'a basın.', confirm: true, allowEmpty: true });
    if (pw === null) return;
    const d = await DB.backup(), body = await yedekGovdesi(d, pw);
    downloadBlob(new Blob([body], { type: 'application/json' }), `optik-kurum-yedek-${today()}${pw ? '-sifreli' : ''}.json`);
    kurum.sonYedek = new Date().toISOString(); await DB.put('ayar', kurum); renderKurum();
    status(pw ? 'Şifreli yedek indirildi ve aynı parolayla açılarak doğrulandı.' : 'Yedek indirildi. Dosya şifresiz ve öğrenci bilgileri içeriyor; güvenli bir yerde saklayın.');
  } catch (err) { fail(err); }
});
$('ku-restore').addEventListener('change', async () => {
  const f = $('ku-restore').files[0]; $('ku-restore').value = ''; if (f) await restoreFrom(f);
});
// yedek klasöründen seçilen dosya (otoyedek-ui.js)
window.addEventListener('kp-geri-yukle', (e) => restoreFrom(e.detail, true));
/** Yedek dosyasını geri yükler. klasorden: şu anki veri, elle indirme yerine otomatik yedek klasörüne yazılır (yazılabiliyorsa). */
async function restoreFrom(f, klasorden) {
  try {
    let d = JSON.parse(await f.text());
    if (d && d.tur === '4d1a-optik-kurum-yedek-sifreli') {
      const acik = await otoYedek.anahtarlaAc(d);
      const pw = acik ? '' : await askPassword({ title: 'Şifreli yedek', text: 'Bu yedek şifreli. Yedeği alırken yazdığınız parolayı girin.' }); if (!acik && !pw) { status('Geri yükleme iptal edildi.'); return; }
      d = acik || await DB.decryptBackup(d, pw);
    }
    DB.checkBackup(d);
    const say = (k) => (Array.isArray(d[k]) ? d[k].length : 0), tarih = d.tarih ? new Date(d.tarih).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' }) : 'tarihsiz';
    const simdi = `${students.length} öğrenci, ${exams.length} sınav`;
    // geri yükleme bu bilgisayardaki bütün kurum verisinin yerine geçer: önce açık onay, sonra otomatik güvenlik yedeği
    if (!window.confirm(`Yedek (${tarih}): ${say('ogrenci')} öğrenci, ${say('sinav')} sınav, ${say('sonuc')} sonuç.\nŞu anki veri (${simdi}) silinip yerine bu yedek yazılacak. Önce şu anki verinin yedeği alınacak.\nKâğıt görüntüleri yedeğe girmez: aynı kayda geri dönen sonuçlarda korunur, diğerlerinde silinir.\nDevam edilsin mi?`)) { status('Geri yükleme iptal edildi.'); return; }
    const bos = !students.length && !exams.length && !forms.length && !resultCounts.size; // yeni bilgisayar: yedeklenecek bir şey yok
    if (klasorden && (bos || ['yazildi', 'bos'].includes(await otoYedek.yedekle({ once: true })))) { await applyRestore(d); status(bos ? 'Yedek geri yüklendi.' : 'Yedek geri yüklendi. Önceki veri de yedek klasörüne yazıldı.'); return; }
    // önce şu anki verinin yedeği (isteğe bağlı parolayla) iner; kullanıcı dosyanın indiğini teyit etmeden geri yükleme yapılmaz
    const onPw = await askPassword({ title: 'Şu anki verinin yedeği', text: 'Geri yüklemeden önce şu anki veri yedeklenecek. Şifrelemek için parola yazın (iki kez) ya da şifresiz için boş bırakın.', confirm: true, allowEmpty: true });
    if (onPw === null) { status('Geri yükleme iptal edildi.'); return; }
    const once = await DB.backup(); downloadBlob(new Blob([await yedekGovdesi(once, onPw)], { type: 'application/json' }), `optik-kurum-yedek-geri-yukleme-oncesi-${today()}${onPw ? '-sifreli' : ''}.json`);
    if (!window.confirm('Şu anki verinin yedeği indirildi mi? İndirilenler klasörünüzde "geri-yukleme-oncesi" dosyasını görüyorsanız Tamam\'a basın. Görmüyorsanız Vazgeç\'e basın; hiçbir şey silinmez.')) { status('Geri yükleme yapılmadı. Önce yedeğin indiğinden emin olun.'); return; }
    await applyRestore(d); status('Yedek geri yüklendi. Önceki verinin yedeği de indirildi.');
  } catch (err) { fail(err instanceof SyntaxError ? new Error('Yedek dosyası okunamadı.') : err); }
}
async function applyRestore(d) {
  await DB.restore(d); dropSession(); editingExam = null; $('ex-form').hidden = true; resetStudentForm(); kurum = { id: 'kurum', ad: '', logo: '' }; await loadAll(); renderKurum();
}
$('ku-persist').addEventListener('click', async () => {
  if (!navigator.storage || !navigator.storage.persist) { status('Bu tarayıcı kalıcı depolamayı desteklemiyor.'); return; }
  const ok = await navigator.storage.persist(); status(ok ? 'Kalıcı depolama açıldı; tarayıcı yer darlığında verileri kendiliğinden silmez.' : 'Tarayıcı kalıcı depolama izni vermedi. Düzenli yedek almayı unutmayın.'); renderKurum();
});
const wipeAsk = (on) => { $('ku-wipe-yes').hidden = $('ku-wipe-no').hidden = !on; $('ku-wipe').hidden = on; $(on ? 'ku-wipe-no' : 'ku-wipe').focus(); };
$('ku-wipe').addEventListener('click', () => wipeAsk(true));
$('ku-wipe-no').addEventListener('click', () => wipeAsk(false));
$('ku-wipe-yes').addEventListener('click', async () => { await DB.wipe(); E.forgetSheets(); try { localStorage.removeItem('optik-sms-tpl'); } catch { /* depolama kapalı */ } $('rs-sms-tpl').value = SMS_DEFAULT; dropSession(); editingExam = null; $('ex-form').hidden = true; resetStudentForm(); kurum = { id: 'kurum', ad: '', logo: '' }; wipeAsk(false); await loadAll(); renderKurum(); status('Bütün veriler silindi.'); });

/* ---------- yayınevi formları ---------- */
const formsUi = initForms({ status, fail, onChange: () => loadAll() });

/* ---------- yükleme ---------- */
async function loadAll() {
  [students, exams, forms] = await Promise.all([DB.all('ogrenci'), DB.all('sinav'), DB.all('form')]);
  formsUi.render(forms); fillFormSelect();
  kurum = (await DB.get('ayar', 'kurum')) || kurum;
  await aktarimUi.load();
  studentsRev++; await refreshCounts();
  fillSinifSelects(); fillExamSelects(); renderStudents(); renderRead();
  const sel = tabs.find((t) => t.getAttribute('aria-selected') === 'true');
  if (sel && sel.id === 'tab-sonuc') await renderResults(); if (sel && sel.id === 'tab-analiz') await renderAnalysis();
}
// yazılı puan tablosu sınavı kaydettiğinde: önbellek ve açık form güncellenir (ekran yeniden çizilmez, odak kaybolmaz)
window.addEventListener('kp-exam-saved', (e) => {
  const x = e.detail, k = exams.findIndex((y) => y.id === x.id); if (k >= 0) exams[k] = x;
  if (editingExam && editingExam.id === x.id) editingExam = { ...editingExam, yaziliPuan: x.yaziliPuan };
});
// başka sekme (kitapçık, salon) sınavı değiştirdiğinde: listeler yenilenir, açık sınav formu güncel kayıtla yeniden doldurulur
window.addEventListener('kp-reload', () => loadAll().then(() => {
  const id = editingExam && editingExam.id, fresh = id && exams.find((e) => e.id === id);
  if (fresh && !$('ex-form').hidden && !examDirty()) openExam(fresh); // yazılmakta olan form silinmez; kaydederken çakışma denetlenir
}).catch(fail));
/* Başka bir sekmede (ya da pencerede) yapılan değişiklik: yazma durulunca listeler yenilenir. Okuma sürerken, kontrol kutusu ya da
   Sonuçlar'da bir düzeltme açıkken ve yazı yazılırken beklenir; arka plandaki sekme öne gelince yenilenir. */
let sekmeSaat = 0, sonYazi = 0, sekmeBekliyor = false;
document.addEventListener('input', () => { sonYazi = Date.now(); }, true);
const sekmeMesgul = () => busy || Date.now() - sonYazi < 4000 || !$('rd-review-panel').hidden || !$('rs-links-box').hidden || !!document.querySelector('#rs-rows .kp-pin, dialog[open]');
function sekmeYenile() {
  clearTimeout(sekmeSaat);
  sekmeSaat = setTimeout(() => {
    if (document.hidden) return; // öne gelince (visibilitychange)
    if (sekmeMesgul()) { sekmeYenile(); return; }
    sekmeBekliyor = false; window.dispatchEvent(new CustomEvent('kp-reload'));
  }, 1200);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && sekmeBekliyor) sekmeYenile(); });
window.addEventListener('kp-baska-sekme', (e) => {
  // veri topluca silindi ya da yedekten geri yüklendi: bu sekmede okunmuş kâğıtlar ve açık formlar eski veriye aittir, yenisine yazılmaz
  if (e.detail === 'silindi' || e.detail === 'yuklendi') {
    if (okuma) okuma.dur = true;
    dropSession(); editingExam = null; $('ex-form').hidden = true; resetStudentForm(); kurum = { id: 'kurum', ad: '', logo: '' };
    status(e.detail === 'silindi' ? 'Bütün veriler başka bir sekmede silindi.' : 'Başka bir sekmede yedek geri yüklendi; liste yenilendi.');
  }
  sekmeBekliyor = true; sekmeYenile();
});
// Dar ekranda yatay kaydırılan tablolar klavyeyle de kaydırılabilsin: kutu odaklanabilir bir bölge olur (WCAG 2.1.1).
function scrollableTables(root) {
  for (const w of root.querySelectorAll ? root.querySelectorAll('.kp-tablewrap:not([tabindex])') : []) {
    // bölge adı tablodan önceki en yakın başlıktan gelir; aynı sekmede iki tablo aynı adı almasın
    const h = [...(w.closest('section, .kp-panel, [role=tabpanel]')?.querySelectorAll('h2, h3, summary') || [])].filter((x) => x.compareDocumentPosition(w) & Node.DOCUMENT_POSITION_FOLLOWING).pop();
    w.tabIndex = 0; w.setAttribute('role', 'region'); w.setAttribute('aria-label', `${h ? h.textContent.trim() + ': ' : ''}tablo`);
  }
}
scrollableTables(document);
new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches('.kp-tablewrap')) scrollableTables(n.parentNode); else scrollableTables(n); } }).observe(document.body, { childList: true, subtree: true });
// Adresteki bölüm (…/kurum/#okuma), öteki modüller sekmeyi dinlemeye başladıktan sonra açılır.
const acilis = tabs.find((t) => t.id === `tab-${location.hash.slice(1)}`);
if (acilis) { if (document.readyState === 'complete') acilis.click(); else window.addEventListener('load', () => acilis.click(), { once: true }); }
loadAll().catch((err) => fail(new Error('Tarayıcı deposu açılamadı. Gizli pencerede ya da depolamanın kapalı olduğu bir tarayıcıda olabilirsiniz.')));
await tick();

