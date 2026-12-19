// Analiz sekmesi → Öğretmen raporu (ders ders PDF) ve veli görüşmesi sayfası (PDF).
// Bütün hesap ve PDF bu bilgisayarda yapılır; hiçbir şey gönderilmez.
import { showError, friendlyError, loadScript, downloadBlob, getPdfLib } from '../../assets/js/ba.js';
import * as DB from './db.js';
import { evaluate, rank } from './analiz.js';
import { loadParams } from './sablon.js';
import { loadFonts } from './karne.js';
import { teacherReport, flagQuestion, parentSheet } from './ogretmen.js';
import { earlyWarnings } from './takip.js';

const $ = (id) => document.getElementById(id);
const VENDOR = new URL('../../vendor/', import.meta.url).href;
const coll = new Intl.Collator('tr', { numeric: true });
const fail = (err) => { console.error(err); showError($('kp-error'), friendlyError(err)); };
const TR = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
const fileSafe = (s) => String(s).toLocaleLowerCase('tr-TR').replace(/[çğıöşüâîû]/g, (c) => TR[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sinav';
const pc = (v) => (v == null ? '–' : `%${Math.round(v * 100)}`);
const f2 = (v) => (v == null ? '–' : Number(v).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const dt = (s) => (s ? new Date(s).toLocaleDateString('tr-TR') : '');
const say = (t) => { $('an-rp-info').textContent = t; };

async function loadAllSeries() {
  const [students, exams, kurum] = await Promise.all([DB.all('ogrenci'), DB.all('sinav'), DB.get('ayar', 'kurum')]);
  const byNo = new Map(students.map((s) => [s.no, s])), series = [];
  for (const ex of exams.slice().sort((a, b) => String(a.tarih || '').localeCompare(String(b.tarih || '')) || a.id - b.id)) {
    const P = ex.scoreType ? await loadParams(ex.scoreType).catch(() => null) : null;
    const rows = (await DB.byExam(ex.id)).map((r) => { const st = byNo.get(r.no) || {}; return { ...r, ad: st.ad || '', sinif: st.sinif || '', ev: evaluate(ex, r, P) }; });
    series.push({ exam: ex, rows: rank(rows, ex.scoreType && P ? 'puan' : 'net') });
  }
  return { students, series, kurum: kurum || {} };
}

/** pdf-lib ile sayfa yazıcı: metin, çizgi, tablo; taşınca yeni sayfa. */
async function pdfWriter(title) {
  const PDFLib = await getPdfLib();
  await loadScript(`${VENDOR}pdf-lib-fontkit@1.1.1/fontkit.umd.min.js`);
  const fnt = await loadFonts(), { rgb } = PDFLib;
  const doc = await PDFLib.PDFDocument.create(); doc.registerFontkit(window.fontkit);
  doc.setProducer('4D1A Optik Okuma'); doc.setCreator('araclar.4d1a.com'); doc.setTitle(title);
  const reg = await doc.embedFont(fnt.regular, { subset: true }), bold = await doc.embedFont(fnt.bold, { subset: true });
  const C = { ink: rgb(0.1, 0.12, 0.16), mute: rgb(0.42, 0.45, 0.5), line: rgb(0.82, 0.84, 0.87), acc: rgb(0.11, 0.23, 0.45), red: rgb(0.75, 0.15, 0.12), band: rgb(0.95, 0.96, 0.975) };
  const W = 595.28, H = 841.89, M = 36;
  const w = { doc, C, W, H, M, pg: null, y: 0, head: null };
  w.width = (s, size, b) => (b ? bold : reg).widthOfTextAtSize(String(s ?? ''), size);
  w.fit = (s, size, max, b) => { s = String(s ?? ''); if (w.width(s, size, b) <= max) return s; while (s.length > 1 && w.width(s + '…', size, b) > max) s = s.slice(0, -1); return s + '…'; };
  w.text = (s, x, y, o = {}) => {
    const size = o.size || 9, b = !!o.bold, str = o.max ? w.fit(s, size, o.max, b) : String(s ?? ''), tw = w.width(str, size, b);
    w.pg.drawText(str, { x: o.align === 'right' ? x - tw : o.align === 'center' ? x - tw / 2 : x, y, size, font: b ? bold : reg, color: o.color || C.ink });
  };
  w.rule = (y, c = C.line, t = 0.6) => w.pg.drawRectangle({ x: M, y, width: W - 2 * M, height: t, color: c });
  w.page = () => { w.pg = doc.addPage([W, H]); w.y = H - M; if (w.head) w.head(); };
  w.need = (h) => { if (w.y - h < M + 24) { w.footer(); w.page(); return true; } return false; };
  w.footer = () => { if (w.foot) w.text(w.foot, M, M - 6, { size: 6.5, color: C.mute }); };
  /** Tablo: cols [{ t, w, align }], rows [[...]], o.color(ri, ci, v) → renk. Başlık sayfa geçince tekrarlanır. */
  w.table = (cols, rows, o = {}) => {
    const size = o.size || 8.5, rh = size + 6.5, xs = []; let x = M;
    const total = cols.reduce((s, c) => s + c.w, 0), k = (W - 2 * M) / total;
    cols.forEach((c) => { xs.push(x); x += c.w * k; });
    const cell = (v, ci, y, b, color) => { const c = cols[ci], cw = c.w * k - 6; if (c.align === 'right') w.text(v, xs[ci] + c.w * k - 3, y, { size, bold: b, color, align: 'right', max: cw }); else w.text(v, xs[ci] + 3, y, { size, bold: b, color, max: cw }); };
    const header = () => { w.pg.drawRectangle({ x: M, y: w.y - rh + 3, width: W - 2 * M, height: rh, color: C.band }); cols.forEach((c, ci) => cell(c.t, ci, w.y - rh + 7.5, true, C.mute)); w.y -= rh; };
    header();
    rows.forEach((r, ri) => {
      if (w.need(rh)) header();
      r.forEach((v, ci) => cell(v, ci, w.y - rh + 7.5, o.bold && o.bold(ri, ci), o.color ? o.color(ri, ci, v) : C.ink));
      w.y -= rh; w.rule(w.y + 2.5, C.line, 0.4);
    });
    w.y -= 6;
  };
  w.h = (t, size = 11) => { w.need(size + 30); w.y -= size + 8; w.text(t, M, w.y, { size, bold: true, color: C.acc }); w.y -= 8; };
  w.save = async () => { w.footer(); return new Blob([await doc.save({ useObjectStreams: false })], { type: 'application/pdf' }); };
  return w;
}

/* ---------- öğretmen raporu ---------- */
async function teacherPdf() {
  const exId = $('an-exam').value; if (!exId) { say('Önce bir sınav seçin.'); return; }
  const { series, kurum } = await loadAllSeries();
  const s = series.find((x) => String(x.exam.id) === exId); if (!s) return;
  const ex = s.exam, rep = teacherReport(ex, s.rows), only = $('an-rp-ders').value;
  if (!rep.length || !rep[0].kurum.n) { say('Bu sınavda anahtarla puanlanmış sonuç yok.'); return; }
  const list = only === '' ? rep : rep.filter((d) => d.ad === only);
  const w = await pdfWriter(`${ex.ad} öğretmen raporu`);
  w.foot = 'Oranlar bu sınavda okunan kâğıtlara göredir. Rapor 4D1A Optik Okuma ile bu bilgisayarda hazırlandı; kâğıtlar ve sonuçlar hiçbir yere gönderilmedi.';
  for (const d of list) {
    w.head = () => { w.text(kurum.ad || '', w.M, w.y - 10, { size: 8, color: w.C.mute }); w.text(`${ex.ad}${ex.tarih ? ' · ' + dt(ex.tarih) : ''}`, w.W - w.M, w.y - 10, { size: 8, color: w.C.mute, align: 'right' }); w.y -= 16; };
    w.page();
    w.y -= 14; w.text(`${d.ad} öğretmen raporu`, w.M, w.y, { size: 15, bold: true, color: w.C.acc });
    w.y -= 14; w.text(`${d.q} soru (${d.from}–${d.to}) · ${d.kurum.n} öğrenci · kurum ortalaması ${f2(d.kurum.net)} net (${pc(d.kurum.oran)})`, w.M, w.y, { size: 9, color: w.C.mute });
    w.y -= 6; w.rule(w.y, w.C.acc, 1);
    w.h('Şubeler');
    w.table([{ t: 'Şube', w: 3 }, { t: 'Öğrenci', w: 1.4, align: 'right' }, { t: 'Ortalama net', w: 2, align: 'right' }, { t: 'Başarı', w: 1.5, align: 'right' }, { t: 'Kuruma göre', w: 2, align: 'right' }],
      d.subeler.map((x) => [x.sinif, x.n, f2(x.net), pc(x.oran), x.net == null ? '–' : `${x.net >= d.kurum.net ? '+' : ''}${f2(x.net - d.kurum.net)}`]),
      { color: (ri, ci) => (ci === 4 && d.subeler[ri].net < d.kurum.net ? w.C.red : w.C.ink) });
    const subeler = d.subeler.map((x) => x.sinif), many = subeler.length > 6;
    w.h('Sorular');
    w.text(`Şube sütunları doğru yüzdesidir.${many ? ' Şube çok olduğu için ilk altı şube gösterildi; tamamı Excel dökümünde.' : ''} "Çeldirici": en çok işaretlenen yanlış şık.`, w.M, w.y, { size: 7.5, color: w.C.mute }); w.y -= 6;
    const shown = subeler.slice(0, 6);
    w.table([{ t: 'Soru', w: 1, align: 'right' }, { t: 'Cevap', w: 1.1 }, { t: 'Kurum', w: 1.3, align: 'right' }, ...shown.map((c) => ({ t: c, w: 1.3, align: 'right' })), { t: 'Çeldirici', w: 1.6 }, { t: 'Boş', w: 1, align: 'right' }, { t: 'Bakılacak', w: 2 }],
      d.sorular.map((q) => (q.iptal ? [q.no, 'iptal', '', ...shown.map(() => ''), '', '', ''] : [q.no, q.key, pc(q.kurum), ...shown.map((c) => pc(q.sube[c])), q.celdirici ? `${q.celdirici} (${pc(q.celdiriciOran)})` : '–', pc(q.bos), flagQuestion(q)])),
      { color: (ri, ci, v) => { const q = d.sorular[ri]; if (q.iptal) return w.C.mute; if (ci === 2 + shown.length + 3 && v) return w.C.red; if (ci >= 2 && ci < 3 + shown.length) { const r = ci === 2 ? q.kurum : q.sube[shown[ci - 3]]; return r != null && r < 0.3 ? w.C.red : w.C.ink; } return w.C.ink; } });
    if (d.kazanimlar.length) {
      w.h('Kazanımlar (en zayıf üstte)');
      w.table([{ t: 'Kazanım', w: 5 }, { t: 'Sorular', w: 1.8 }, { t: 'Kurum', w: 1.2, align: 'right' }, ...shown.map((c) => ({ t: c, w: 1.2, align: 'right' }))],
        d.kazanimlar.map((k) => [k.kod, k.sorular.join(', '), pc(k.kurum), ...shown.map((c) => pc(k.sube[c]))]),
        { color: (ri, ci) => { const k = d.kazanimlar[ri], r = ci === 2 ? k.kurum : ci > 2 ? k.sube[shown[ci - 3]] : null; return r != null && r < 0.5 ? w.C.red : w.C.ink; } });
    } else { w.y -= 4; w.text('Bu derste kazanım tanımlanmamış; Sınavlar sekmesinde "Kazanımlar" kutusuna yazılırsa burada kazanım tablosu çıkar.', w.M, w.y, { size: 8, color: w.C.mute }); w.y -= 10; }
    w.footer();
  }
  w.footer = () => {}; // son sayfanın altlığı döngüde yazıldı
  const name = `ogretmen-raporu-${fileSafe(ex.ad)}${only ? '-' + fileSafe(only) : ''}.pdf`;
  downloadBlob(await w.save(), name);
  say(`${list.length} ders için öğretmen raporu indirildi.`);
}

/* ---------- veli görüşmesi sayfası ---------- */
function parentPage(w, st, sheet, warns, kurum) {
  w.head = null; w.page();
  w.text(kurum.ad || 'Veli görüşmesi', w.M, w.y - 14, { size: 14, bold: true, color: w.C.acc });
  w.text(`Görüşme tarihi: ${new Date().toLocaleDateString('tr-TR')}`, w.W - w.M, w.y - 14, { size: 8.5, color: w.C.mute, align: 'right' });
  w.y -= 36; w.text(st.ad || st.no, w.M, w.y, { size: 13, bold: true });
  w.text(`Öğrenci no: ${st.no}${st.sinif ? '   ·   Şube: ' + st.sinif : ''}`, w.M, w.y - 14, { size: 9, color: w.C.mute });
  w.y -= 22; w.rule(w.y, w.C.acc, 1);
  // özet maddeler
  const notes = [];
  if (sheet.gucluDers) notes.push(`Kurum ortalamasına göre en güçlü ders: ${sheet.gucluDers}.`);
  if (sheet.zayifDers) notes.push(`Kurum ortalamasının en çok altında kalan ders: ${sheet.zayifDers}.`);
  if (sheet.bosEgilim) notes.push(`Sınavların son çeyreğinde boş bırakma ${pc(sheet.bosEgilim.son)} (ilk çeyrekte ${pc(sheet.bosEgilim.ilk)}): süre yönetimi konuşulabilir.`);
  for (const u of warns) notes.push(u.charAt(0).toLocaleUpperCase('tr-TR') + u.slice(1) + '.');
  if (notes.length) { w.h('Öne çıkanlar', 10.5); for (const n of notes) { w.y -= 12; w.text(`• ${n}`, w.M + 4, w.y, { size: 9, max: w.W - 2 * w.M - 8 }); } w.y -= 4; }
  // sınavlar
  const ex = sheet.sinavlar.slice(-8);
  w.h('Denemeler', 10.5);
  w.table([{ t: 'Sınav', w: 4 }, { t: 'Tarih', w: 1.6 }, { t: 'Net', w: 1.3, align: 'right' }, { t: 'Kurum sırası', w: 1.7, align: 'right' }, { t: 'Şube sırası', w: 1.7, align: 'right' }],
    ex.map((x) => (x.katilim ? [x.ad, dt(x.tarih), f2(x.net), x.sira ? `${x.sira} / ${x.kurumN}` : '–', x.subeSira ? `${x.subeSira} / ${x.subeN}` : '–'] : [x.ad, dt(x.tarih), 'girmedi', '', ''])),
    { color: (ri) => (ex[ri].katilim ? w.C.ink : w.C.red), size: 8.5 });
  // dersler
  if (sheet.dersler.length) {
    const k = Math.min(5, sheet.sinavlar.length), off = sheet.sinavlar.length - k;
    w.h('Ders başarısı (doğru yüzdesine çevrilmiş net)', 10.5);
    w.table([{ t: 'Ders', w: 3 }, ...sheet.sinavlar.slice(off).map((x) => ({ t: x.ad, w: 1.3, align: 'right' })), { t: 'Ortalama', w: 1.4, align: 'right' }, { t: 'Kurum ort.', w: 1.4, align: 'right' }],
      sheet.dersler.map((d) => [d.ad, ...d.oranlar.slice(off).map(pc), pc(d.ort), pc(d.kurumOrt)]),
      { size: 8.5, color: (ri, ci) => { const d = sheet.dersler[ri]; return ci === k + 1 && d.ort != null && d.kurumOrt != null && d.ort < d.kurumOrt ? w.C.red : w.C.ink; } });
  }
  if (sheet.zayifKazanim.length) {
    w.h('Tekrar edilmesi önerilen kazanımlar (bütün denemelerde)', 10.5);
    for (const z of sheet.zayifKazanim.slice(0, 8)) { w.y -= 12; w.text(`• ${z.kod}`, w.M + 4, w.y, { size: 8.5, max: w.W - 2 * w.M - 90 }); w.text(`${z.dogru} / ${z.toplam} doğru`, w.W - w.M, w.y, { size: 8.5, color: w.C.mute, align: 'right' }); }
    w.y -= 4;
  }
  // görüşme notları: kalan alanı çizgili bırak
  w.h('Görüşme notları ve sonraki hedef', 10.5);
  const bottom = w.M + 60;
  for (let y = w.y - 16; y > bottom; y -= 18) w.pg.drawRectangle({ x: w.M, y, width: w.W - 2 * w.M, height: 0.4, color: w.C.line });
  w.text('Rehber öğretmen', w.M, w.M + 30, { size: 8.5, color: w.C.mute }); w.text('Veli', w.W - w.M - 160, w.M + 30, { size: 8.5, color: w.C.mute });
  w.pg.drawRectangle({ x: w.M, y: w.M + 42, width: 160, height: 0.5, color: w.C.mute }); w.pg.drawRectangle({ x: w.W - w.M - 160, y: w.M + 42, width: 160, height: 0.5, color: w.C.mute });
  w.text('Netler kurum içi denemelere göredir; puanlar yaklaşıktır. Sayfa 4D1A Optik Okuma ile bu bilgisayarda hazırlandı.', w.M, w.M + 8, { size: 6.5, color: w.C.mute });
}

async function parentPdf(scope) {
  const { students, series, kurum } = await loadAllSeries();
  let list;
  if (scope === 'one') { const no = $('an-student').value; if (!no) { say('Önce "Öğrenci gelişimi" bölümünden bir öğrenci seçin.'); return; } list = students.filter((s) => s.no === no); if (!list.length) list = [{ no, ad: '', sinif: '' }]; }
  else { const c = $('an-rp-sinif').value; list = students.filter((s) => !c || s.sinif === c).sort((a, b) => coll.compare(a.sinif || '', b.sinif || '') || coll.compare(a.ad || '', b.ad || '')); }
  const used = series.filter((s) => s.rows.some((r) => r.ev.ok));
  if (!used.length) { say('Henüz puanlanmış sonuç yok.'); return; }
  const warns = new Map(earlyWarnings(used, list).map((x) => [x.no, x.uyarilar]));
  const w = await pdfWriter('Veli görüşmesi'); w.foot = '';
  let n = 0;
  for (const st of list) {
    const sheet = parentSheet(st.no, used);
    if (!sheet.sinavlar.some((x) => x.katilim)) continue;
    parentPage(w, st, sheet, warns.get(st.no) || [], kurum); n++;
  }
  if (!n) { say('Seçilen öğrenciler için sonuç bulunamadı.'); return; }
  const name = scope === 'one' ? `veli-gorusmesi-${fileSafe(list[0].ad || list[0].no)}.pdf` : `veli-gorusmesi-${fileSafe($('an-rp-sinif').value || 'tum-subeler')}.pdf`;
  downloadBlob(await w.save(), name);
  say(`${n} öğrenci için veli görüşmesi sayfası indirildi.`);
}

/* ---------- seçimler ---------- */
async function fillChoices() {
  const [students, exams] = await Promise.all([DB.all('ogrenci'), DB.all('sinav')]);
  const ex = exams.find((x) => String(x.id) === $('an-exam').value), d = $('an-rp-ders'), keep = d.value;
  d.length = 1; for (const s of (ex && ex.sections) || []) d.append(new Option(s.name, s.name));
  d.value = [...d.options].some((o) => o.value === keep) ? keep : '';
  const c = $('an-rp-sinif'), k2 = c.value; c.length = 1;
  for (const v of [...new Set(students.map((s) => s.sinif).filter(Boolean))].sort(coll.compare)) c.append(new Option(v, v));
  c.value = [...c.options].some((o) => o.value === k2) ? k2 : '';
}
const busy = (btn, fn) => async () => { btn.disabled = true; say('Hazırlanıyor…'); try { await fn(); } catch (e) { say(''); fail(e); } finally { btn.disabled = false; } };
$('an-rp-teacher').addEventListener('click', busy($('an-rp-teacher'), teacherPdf));
$('an-rp-parent').addEventListener('click', busy($('an-rp-parent'), () => parentPdf('one')));
$('an-rp-parents').addEventListener('click', busy($('an-rp-parents'), () => parentPdf('all')));
$('tab-analiz').addEventListener('click', () => fillChoices().catch(fail));
$('an-exam').addEventListener('change', () => fillChoices().catch(fail));
window.addEventListener('kp-reload', () => fillChoices().catch(fail));
