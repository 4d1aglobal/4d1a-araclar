// Kurum paneli ilk kullanım rehberi: adımların durumu, tek tuşla örnek kurum verisi ve örnek taranmış kâğıtlar.
// Örnek kayıtlar "ornek: true" ile işaretlenir ve yalnızca onlar silinir. Veri bu bilgisayarda kalır.
import { downloadBlob, showError, friendlyError } from '../../assets/js/ba.js';
import { sample, pagesPdf } from '../form.js';
import * as DB from './db.js';
import { tplById } from './sablon.js';

const $ = (id) => document.getElementById(id);
const fail = (err) => { console.error(err); showError($('kp-error'), err && err.message && /[çğıöşüÇĞİÖŞÜ]/.test(err.message) ? err.message : friendlyError(err)); };
const status = (m) => { $('kp-status').textContent = m || ''; };
const HIDE = 'optik-rehber-gizle', SEEN = 'optik-rehber-sonuc';

export const SAMPLE_KEY = 'ABCDEDCBAEBCADEACBDEABCDEDCBAEBCADEACBDE'; // 40 soru
const NAMES = [['Ada Yılmaz', '11-A'], ['Burak Demir', '11-A'], ['Ceren Kaya', '11-A'], ['Deniz Şahin', '11-A'], ['Emre Çelik', '11-A'], ['Fatma Arslan', '11-A'],
  ['Gökhan Öztürk', '11-B'], ['Hande Aydın', '11-B'], ['İlker Koç', '11-B'], ['Jale Kurt', '11-B'], ['Kerem Özdemir', '11-B'], ['Lale Güneş', '11-B']];
export const SAMPLE_NOS = NAMES.map((_, i) => String(9001 + i));

function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/** Örnek kurum: 12 öğrenci, 40 soruluk deneme, okunmuş sonuçlar (yetenek düzeyleri farklı, sonuçlar tohumla hep aynı). */
export async function loadSample() {
  const have = new Set((await DB.all('ogrenci')).map((s) => String(s.no)));
  const list = NAMES.map(([ad, sinif], i) => ({ no: SAMPLE_NOS[i], ad, sinif, veliTel: '', ornek: true })).filter((s) => !have.has(s.no));
  if (list.length) await DB.putMany('ogrenci', list);
  const exams = await DB.all('sinav');
  let ex = exams.find((e) => e.ornek);
  if (!ex) {
    const sec = [['Türkçe', 1, 10, ''], ['Matematik', 11, 25, ''], ['Fen Bilimleri', 26, 40, '']];
    ex = { ornek: true, sablon: tplById('serbest').id, ad: 'Örnek Deneme', tarih: new Date().toISOString().slice(0, 10), n: 40, choices: 5, penalty: 4, scoreType: '',
      booklet: false, books: 2, keyA: SAMPLE_KEY, keyB: '', keyC: '', keyD: '', sections: sec.map(([name, from, to]) => ({ name, from, to, code: '' })),
      kazanim: Array.from({ length: 40 }, (_, q) => (q < 5 ? 'T.1 Paragraf' : q < 10 ? 'T.2 Dil bilgisi' : q < 18 ? 'M.1 Sayılar' : q < 25 ? 'M.2 Problemler' : q < 33 ? 'F.1 Kuvvet' : 'F.2 Madde')),
      kazanimText: '1-5: T.1 Paragraf\n6-10: T.2 Dil bilgisi\n11-18: M.1 Sayılar\n19-25: M.2 Problemler\n26-33: F.1 Kuvvet\n34-40: F.2 Madde', iptal: {}, iptalText: '', iptalKural: '' };
    ex.id = await DB.put('sinav', ex);
  }
  const done = new Set((await DB.byExam(ex.id)).map((r) => String(r.no)));
  const R = rng(4242), rows = [];
  SAMPLE_NOS.forEach((no, i) => {
    if (done.has(no)) return;
    const skill = 0.35 + (i * 7 % 12) / 20; // 0,35–0,9
    let ans = '';
    for (let q = 0; q < 40; q++) { const r = R(); ans += r < skill ? SAMPLE_KEY[q] : r < skill + (1 - skill) * 0.6 ? 'ABCDE'[(('ABCDE'.indexOf(SAMPLE_KEY[q])) + 1 + Math.floor(R() * 4)) % 5] : ' '; }
    rows.push({ sinavId: ex.id, no, booklet: '', answers: ans, kontrol: [], kaynak: 'örnek', tarih: new Date().toISOString(), ornek: true });
  });
  if (rows.length) await DB.putMany('sonuc', rows);
  return { students: list.length, exam: ex, results: rows.length };
}

/** Yalnızca örnek kayıtları siler. */
export async function clearSample() {
  const exams = (await DB.all('sinav')).filter((e) => e.ornek);
  for (const e of exams) await DB.deleteExam(e.id);
  for (const r of (await DB.all('sonuc')).filter((x) => x.ornek)) await DB.del('sonuc', r.id);
  const st = (await DB.all('ogrenci')).filter((s) => s.ornek);
  for (const s of st) await DB.del('ogrenci', s.id);
  return { exams: exams.length, students: st.length };
}

/** Okuma denemesi için örnek taranmış kâğıtlar (öğrenci numaraları örnek öğrencilerle eşleşir). */
export async function sampleScanPdf() {
  const pages = [];
  for (let i = 0; i < 4; i++) {
    const { canvas } = sample(40, 5, SAMPLE_KEY, 900 + i, { no: SAMPLE_NOS[i], name: NAMES[i][0], rot: i % 2 ? -0.7 : 0.5, title: 'Örnek Deneme', dbl: i === 1 ? 7 : undefined, faint: i === 2 ? 12 : undefined });
    pages.push(canvas);
  }
  return pagesPdf(pages, 0.9);
}

async function refresh() {
  const [st, ex, res] = await Promise.all([DB.all('ogrenci'), DB.all('sinav'), DB.all('sonuc')]);
  const box = $('kp-guide'), hasSample = st.some((s) => s.ornek) || ex.some((e) => e.ornek);
  // adımlar yalnızca kurumun kendi kayıtlarıyla tamamlanır; örnek sınava okunan kâğıtlar da örnektir
  const sampleExams = new Set(ex.filter((e) => e.ornek).map((e) => e.id)), own = res.filter((r) => !r.ornek && !sampleExams.has(r.sinavId)).length > 0;
  const state = { ogrenci: st.some((s) => !s.ornek), sinav: ex.some((e) => !e.ornek), okuma: own, sonuc: own && localStorage.getItem(SEEN) === '1' };
  let next = true;
  for (const li of box.querySelectorAll('[data-step]')) {
    const done = !!state[li.dataset.step], isNext = !done && next;
    if (isNext) next = false;
    li.classList.toggle('is-done', done); li.classList.toggle('is-next', isNext);
    li.querySelector('i').textContent = done ? '✓' : String([...li.parentNode.children].indexOf(li) + 1);
    li.querySelector('em').textContent = done ? ' (tamamlandı)' : isNext ? ' (sıradaki adım)' : '';
  }
  for (const id of ['kg-clear', 'kg-results', 'kg-read', 'kg-active']) $(id).hidden = !hasSample;
  for (const id of ['kg-load', 'kg-intro']) $(id).hidden = hasSample;
  const allDone = Object.values(state).every(Boolean) && !hasSample;
  box.hidden = localStorage.getItem(HIDE) === '1' || allDone;
  return { own };
}

for (const b of document.querySelectorAll('#kp-guide [data-go]')) b.addEventListener('click', async () => {
  const t = $(b.dataset.go);
  if (b.id === 'kg-results') { const ex = await sampleExam(); if (ex) $('rs-exam').value = String(ex.id); }
  t.click(); t.focus({ preventScroll: true }); t.parentNode.scrollIntoView({ block: 'start' });
});
const sampleExam = async () => (await DB.all('sinav')).find((e) => e.ornek);
// örnek kâğıtları indirip yeniden seçtirmeden, okuma alanına bırakılmış gibi verir
$('kg-read').addEventListener('click', async () => {
  const b = $('kg-read'); b.disabled = true;
  try {
    const ex = await sampleExam(); if (!ex) throw new Error('Örnek sınav bulunamadı; örnek verileri silip yeniden yükleyin.');
    status('Örnek kâğıtlar hazırlanıyor…');
    const dt = new DataTransfer(); dt.items.add(new File([await sampleScanPdf()], 'ornek-taranmis-kagitlar.pdf', { type: 'application/pdf' }));
    $('tab-okuma').click();
    $('rd-exam').value = String(ex.id); $('rd-exam').dispatchEvent(new Event('change'));
    const input = $('rd-drop').querySelector('input[type=file]');
    input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    $('rd-drop').scrollIntoView({ block: 'start' });
  } catch (e) { fail(e); }
  b.disabled = false;
});
$('kg-load').addEventListener('click', async () => {
  try {
    const r = await loadSample();
    window.dispatchEvent(new CustomEvent('kp-reload'));
    await refresh();
    status(`Örnek veriler yüklendi: ${r.students} öğrenci, "${r.exam.ad}" ve ${r.results} sonuç. Sonuçlar ve Analiz sekmelerine bakabilir, örnek kâğıtları okutabilirsiniz.`);
  } catch (e) { fail(e); }
});
$('kg-clear').addEventListener('click', async () => {
  const b = $('kg-clear');
  if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Örnek veriler silinsin mi? Evet'; b.classList.add('kp-danger'); setTimeout(() => { delete b.dataset.sure; b.textContent = 'Örnek verileri sil'; b.classList.remove('kp-danger'); }, 5000); return; }
  try {
    delete b.dataset.sure; b.textContent = 'Örnek verileri sil'; b.classList.remove('kp-danger');
    const r = await clearSample();
    window.dispatchEvent(new CustomEvent('kp-reload'));
    await refresh();
    status(`Örnek veriler silindi (${r.students} öğrenci, ${r.exams} sınav). Kendi verileriniz yerinde.`);
  } catch (e) { fail(e); }
});
$('kg-scan').addEventListener('click', async () => {
  const b = $('kg-scan'); b.disabled = true;
  try { downloadBlob(await sampleScanPdf(), 'ornek-taranmis-kagitlar.pdf'); status('Örnek taranmış kâğıtlar indi: Okuma sekmesinde "Örnek Deneme"yi seçip PDF\'i bırakın. Kâğıtlar bilgisayarda üretilmiş yapay taramalardır.'); } catch (e) { fail(e); }
  b.disabled = false;
});
$('kg-hide').addEventListener('click', () => { localStorage.setItem(HIDE, '1'); $('kp-guide').hidden = true; status('Başlangıç kutusu gizlendi. "Kurum ve yedek" sekmesinden yeniden açabilirsiniz.'); });
window.addEventListener('kp-reload', () => refresh().catch(() => {}));
document.addEventListener('click', (e) => { if (e.target && e.target.id === 'ku-guide') { localStorage.removeItem(HIDE); refresh().then(() => { $('kp-guide').hidden = false; $('kp-guide').scrollIntoView({ block: 'start' }); }).catch(fail); } });
// panelin kendi işlemleri (öğrenci ekleme, okuma) sonrası adımlar güncellensin
for (const id of ['tab-ogrenci', 'tab-sinav', 'tab-okuma', 'tab-sonuc']) $(id).addEventListener('click', async () => {
  try {
    if (id === 'tab-sonuc' && (await refresh()).own) localStorage.setItem(SEEN, '1');
    await refresh();
  } catch { /* rehber yardımcıdır; panelin işini durdurmaz */ }
});
refresh().catch(() => {});
