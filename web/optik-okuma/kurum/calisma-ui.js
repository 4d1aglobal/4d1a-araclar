// Sonuçlar sekmesi → Kişiye özel çalışma listesi: ekranda tek öğrenci, PDF'te öğrenci başına ayrı sayfa.
// Hesap ve PDF bu bilgisayarda yapılır; hiçbir şey gönderilmez.
import { showError, friendlyError, downloadBlob } from '../../assets/js/ba.js';
import * as DB from './db.js';
import { evaluate } from './analiz.js';
import { prepareExam, studyPlan } from './calisma.js';
import { pdfWriter } from './pdfyaz.js';

const $ = (id) => document.getElementById(id);
const fail = (err) => { console.error(err); showError($('kp-error'), friendlyError(err)); };
const say = (t) => { $('cl-info').textContent = t; };
const TR = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
const fileSafe = (s) => String(s).toLocaleLowerCase('tr-TR').replace(/[çğıöşüâîû]/g, (c) => TR[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'liste';
const coll = new Intl.Collator('tr', { numeric: true });
const dt = (s) => (s ? new Date(s).toLocaleDateString('tr-TR') : '');
const cap = (s) => s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1);
const MAX = 10; // liste tek sayfaya sığsın; uzadıkça öncelik anlamını yitirir
const sorularText = (list, tek) => list.map((e) => `${tek ? '' : e.deneme + ': '}${e.no.join(', ')}`).join(' · ');
let ack = null;

/** Seçili sınav ve ondan önceki denemeler (kapsama göre), hazır sayımlarıyla; seçili sınavın öğrencileri. */
async function load() {
  const id = +$('rs-exam').value; if (!id) { say('Önce bir sınav seçin.'); return null; }
  const [students, exams, kurum] = await Promise.all([DB.all('ogrenci'), DB.all('sinav'), DB.get('ayar', 'kurum')]);
  const byNo = new Map(students.map((s) => [String(s.no), s]));
  const order = exams.filter((x) => !x.anket).sort((a, b) => String(a.tarih || '').localeCompare(String(b.tarih || '')) || a.id - b.id);
  const at = order.findIndex((x) => x.id === id); if (at < 0) { say('Bu sınav için çalışma listesi hazırlanamaz.'); return null; }
  const prepared = [];
  for (const ex of order.slice(0, at + 1)) {
    const rows = (await DB.byExam(ex.id)).map((r) => { const st = byNo.get(String(r.no)) || {}; return { ...r, ad: st.ad || '', sinif: st.sinif || '', ev: evaluate(ex, r, null) }; });
    prepared.push(prepareExam(ex, rows));
  }
  const sinif = $('rs-sinif').value, cur = prepared[prepared.length - 1];
  const list = [...cur.rows.values()].filter((r) => r.ev.ok && !r.eslesmedi && (!sinif || r.sinif === sinif))
    .sort((a, b) => coll.compare(a.sinif, b.sinif) || coll.compare(a.ad || a.no, b.ad || b.no));
  return { exam: cur.exam, prepared, list, sinif, kurum: kurum || {} };
}
/** "Son 3 deneme" öğrencinin girdiği denemelerdir; girmediği deneme sayılmaz. */
function planOf(d, no) {
  const k = +$('cl-kapsam').value, girdi = d.prepared.filter((p) => { const r = p.rows.get(String(no)); return r && r.ev.ok; });
  return studyPlan(no, k ? girdi.slice(-k) : girdi);
}
/** Kontrol bekleyen kâğıt varken ilk basışta uyarır; yanlış okunan işaret öğrencinin listesine geçmesin. */
function kontrolBekliyor(d, list) {
  const k = +$('cl-kapsam').value; let n = 0;
  for (const r of list) for (const p of d.prepared.filter((x) => x.rows.has(String(r.no))).slice(k ? -k : 0)) if (+p.rows.get(String(r.no)).kontrol > 0) n++;
  const key = `${d.exam.id}|${k}|${list.map((r) => r.no).join()}`;
  if (!n || ack === key) return false;
  ack = key; say('');
  showError($('kp-error'), `Bu listede kullanılacak ${n} kâğıt kontrol bekliyor. Yanlış bir işaret öğrencinin çalışma listesine geçmesin diye önce kontrol kuyruğunu bitirin. Yine de devam etmek için düğmeye bir kez daha basın.`);
  return true;
}
const YOK_KAZANIM = 'Bu denemelerde kazanım girilmemiş; kayıplar ders ders gösteriliyor. Konu listesi için sınavı düzenleyip kazanımları yazın ya da yayınevinin kazanım dosyasını yükleyin.';

async function fill() {
  const sel = $('cl-ogrenci'), keep = sel.value; clear();
  if (!$('cl-box').open) return;
  sel.length = 0;
  if (!$('rs-exam').value) return;
  const d = await load(); if (!d) return;
  sel.length = 0; // aynı anda iki doldurma başlarsa liste ikilenmesin
  for (const r of d.list) sel.append(new Option(`${r.ad || 'Kayıtsız öğrenci'} (${r.no})${r.sinif ? ' · ' + r.sinif : ''}`, r.no));
  if ([...sel.options].some((o) => o.value === keep)) sel.value = keep;
  say(d.list.length ? '' : 'Bu sınavda puanlanmış sonuç yok.');
}
function clear() { $('cl-tablo').hidden = true; $('cl-rows').textContent = ''; say(''); }

async function show() {
  const d = await load(); if (!d) return;
  const r = d.list.find((x) => String(x.no) === $('cl-ogrenci').value); if (!r) { say('Önce bir öğrenci seçin.'); return; }
  if (kontrolBekliyor(d, [r])) return;
  const p = planOf(d, r.no), tb = $('cl-rows'), tek = p.denemeler.length === 1; tb.textContent = '';
  const line = (cells) => { const tr = document.createElement('tr'); for (const t of cells) { const td = document.createElement('td'); td.textContent = t; tr.append(td); } tb.append(tr); };
  for (const x of p.konular.slice(0, MAX)) line([cap(x.oncelik), x.ders, x.konu, x.neden, x.oneri, sorularText(x.sorular, tek)]);
  for (const x of p.konusuz) line(['–', x.ders, 'Kazanımı girilmemiş', `${x.kayip} yanlış ya da boş`, '', sorularText(x.sorular, tek)]);
  $('cl-tablo').hidden = !tb.children.length;
  say([
    `${r.ad || r.no}: ${p.denemeler.length} denemeye bakıldı.`,
    p.konular.length > MAX ? `${p.konular.length} konudan ilk ${MAX} tanesi gösteriliyor.` : '',
    p.duzelen.length ? `Toparlanan konular: ${p.duzelen.map((x) => x.konu).join(', ')}.` : '',
    !p.konular.length && p.konusuz.length ? YOK_KAZANIM : '',
    !p.konular.length && !p.konusuz.length ? 'Çalışılacak yanlış ya da boş soru yok.' : '',
  ].filter(Boolean).join(' '));
}

/* ---------- PDF ---------- */
/** Metni genişliğe göre satırlara böler; son satıra sığmayan kısım "…" olur. */
function wrap(w, s, size, max, n, bold) {
  const words = String(s || '').split(/\s+/).filter(Boolean), out = [];
  while (words.length && out.length < n) {
    let cur = words.shift();
    while (words.length && (out.length === n - 1 || w.width(`${cur} ${words[0]}`, size, bold) <= max)) cur += ' ' + words.shift();
    out.push(w.fit(cur, size, max, bold));
  }
  return out;
}
function page(w, d, r, p) {
  const { C, M, W } = w, full = W - 2 * M, tek = p.denemeler.length === 1;
  const block = (s, x, max, n, o) => { for (const l of wrap(w, s, o.size, max, n, o.bold)) { w.y -= o.size + 3; w.text(l, x, w.y, o); } };
  w.head = () => { w.text(d.kurum.ad || '', M, w.y - 10, { size: 8, color: C.mute, max: full / 2 }); w.text(`${r.ad || 'Kayıtsız öğrenci'} · ${r.no}`, W - M, w.y - 10, { size: 8, color: C.mute, align: 'right', max: full / 2 - 10 }); w.y -= 18; };
  w.page();
  w.y -= 14; w.text('Çalışma listem', M, w.y, { size: 15, bold: true, color: C.acc });
  w.text(`${r.ad || 'Kayıtsız öğrenci'} · ${r.no}${r.sinif ? ' · ' + r.sinif : ''}`, W - M, w.y, { size: 10, bold: true, align: 'right', max: full - 135 });
  w.y -= 3; block(`Bakılan denemeler: ${p.denemeler.map((x) => x.ad + (x.tarih ? ` (${dt(x.tarih)})` : '')).join(', ')}. Soru numaraları kendi kitapçığınıza göredir.${p.konular.length > MAX ? ` ${p.konular.length} konudan ilk ${MAX} tanesi yazıldı.` : ''}`, M, full, 3, { size: 8.5, color: C.mute });
  w.y -= 7; w.rule(w.y, C.acc, 1);
  if (!p.konular.length && !p.konusuz.length) { w.y -= 24; w.text('Bu denemelerde çalışılacak yanlış ya da boş soru yok. Tebrikler!', M, w.y, { size: 11, bold: true }); w.footer(); return; }
  const box = 108, inner = full - 22 - box - 8; let grup = '';
  p.konular.slice(0, MAX).forEach((x, i) => {
    const rows = [[x.konu, 2, { size: 10, bold: true }], [`${x.ders ? x.ders + ' · ' : ''}${x.neden}`, 2, { size: 8, color: C.mute }], [x.oneri, 1, { size: 8.5 }], [`Sorular: ${sorularText(x.sorular, tek)}`, 2, { size: 8, color: C.mute }]]
      .map(([t, n, o]) => ({ o, lines: wrap(w, t, o.size, inner, n, o.bold) }));
    const h = Math.max(46, rows.reduce((t, k) => t + k.lines.length * (k.o.size + 3), 0) + 6); // konu iki sayfaya dağılmasın
    if (w.y - h - (x.oncelik !== grup ? 28 : 0) < M + 24) { w.footer(); w.page(); }
    if (x.oncelik !== grup) { grup = x.oncelik; w.h({ önce: 'Önce bunlar', sonra: 'Sonra bunlar', 'zaman kalırsa': 'Zaman kalırsa' }[grup], 11); }
    const top = w.y;
    w.text(`${i + 1}.`, M + 16, top - 13, { size: 10, bold: true, color: C.acc, align: 'right' });
    for (const k of rows) for (const l of k.lines) { w.y -= k.o.size + 3; w.text(l, M + 22, w.y, k.o); }
    ['☐ Konuyu çalıştım', '☐ Soruları çözdüm', '☐ Tekrar ettim'].forEach((t, k) => w.text(t, W - M - box, top - 13 - k * 13, { size: 8.5 }));
    w.y = top - h; w.rule(w.y, C.line, 0.4);
  });
  if (p.konusuz.length) {
    w.h('Konusu girilmemiş sorular', 10.5);
    for (const x of p.konusuz) { w.need(28); block(`${x.ders}: ${x.kayip} yanlış ya da boş. Sorular: ${sorularText(x.sorular, tek)}`, M + 2, full - 4, 3, { size: 8.5 }); }
  }
  if (p.duzelen.length) { w.h('Toparlanan konular', 10.5); w.need(28); block(`${p.duzelen.map((x) => x.konu).join(', ')}. Son denemede hepsi doğru; ara sıra tekrar yeter.`, M + 2, full - 4, 3, { size: 8.5 }); }
  w.footer();
}

async function pdf(one) {
  const d = await load(); if (!d) return;
  const list = one ? d.list.filter((x) => String(x.no) === $('cl-ogrenci').value) : d.list;
  if (!list.length) { say(one ? 'Önce bir öğrenci seçin.' : 'Bu sınavda puanlanmış sonuç yok.'); return; }
  if (kontrolBekliyor(d, list)) return;
  const w = await pdfWriter(`${d.exam.ad} çalışma listesi`); let konulu = 0;
  w.foot = 'Sıralama, denemelerdeki kayıplara dayanan bir öneridir; öğretmeninizin görüşü esastır. Hazırlayan: 4D1A Optik Okuma (bu bilgisayarda).';
  for (const r of list) { const p = planOf(d, r.no); if (p.konular.length || !p.konusuz.length) konulu++; page(w, d, r, p); }
  w.footer = () => {}; // son sayfanın altlığı yazıldı
  const ek = one ? list[0].ad || list[0].no : d.sinif;
  downloadBlob(await w.save(), `calisma-listesi-${fileSafe(d.exam.ad)}${ek ? '-' + fileSafe(ek) : ''}.pdf`);
  say(`${list.length} öğrenci için çalışma listesi indirildi.${konulu ? '' : ' ' + YOK_KAZANIM}`);
}

const busy = (id, fn) => $(id).addEventListener('click', async () => { const b = $(id); b.disabled = true; try { await fn(); } catch (e) { say(''); fail(e); } finally { b.disabled = false; } });
busy('cl-goster', show); busy('cl-pdf', () => pdf(true)); busy('cl-pdf-hepsi', () => pdf(false));
$('cl-box').addEventListener('toggle', () => fill().catch(fail));
for (const id of ['rs-exam', 'rs-sinif']) $(id).addEventListener('change', () => fill().catch(fail));
for (const id of ['cl-kapsam', 'cl-ogrenci']) $(id).addEventListener('change', clear);
$('tab-sonuc').addEventListener('click', () => setTimeout(() => fill().catch(fail), 0));
window.addEventListener('kp-reload', () => setTimeout(() => fill().catch(fail), 50));
