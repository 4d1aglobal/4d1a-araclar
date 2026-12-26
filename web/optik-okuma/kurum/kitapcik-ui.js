// Kurum paneli → "Kitapçık hazırla" sekmesi. Soru PDF'i bu bilgisayarda okunur, karıştırılmış kitapçıklar
// burada üretilir (vektör olarak, metin bulanıklaşmaz); hiçbir şey sunucuya gönderilmez.
import { createDropzone, setProgress, downloadBlob, showError, friendlyError, loadScript, getPdfJs, getPdfLib, tick } from '../../assets/js/ba.js';
import { zipSync, strToU8 } from '../../vendor/fflate@0.8.3/fflate.browser.mjs';
import * as DB from './db.js';
import { loadFonts } from './karne.js';
import { parseKey } from './analiz.js';
import { analyze, inkBounds, makePlan, keyFor } from './kitapcik.js';

const $ = (id) => document.getElementById(id);
const VENDOR = new URL('../../vendor/', import.meta.url).href;
const LET = 'ABCDE';
const fail = (err) => { console.error(err); showError($('kp-error'), err && err.message && /[çğıöşüÇĞİÖŞÜ]/.test(err.message) ? err.message : friendlyError(err)); };
const status = (m) => { $('kp-status').textContent = m || ''; };
const ascii = (s) => String(s || '').replace(/[çÇ]/g, (c) => (c === 'ç' ? 'c' : 'C')).replace(/[ğĞ]/g, (c) => (c === 'ğ' ? 'g' : 'G')).replace(/ı/g, 'i').replace(/İ/g, 'I')
  .replace(/[öÖ]/g, (c) => (c === 'ö' ? 'o' : 'O')).replace(/[şŞ]/g, (c) => (c === 'ş' ? 's' : 'S')).replace(/[üÜ]/g, (c) => (c === 'ü' ? 'u' : 'U')).replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'sinav';
const keyClean = (s) => parseKey(s).key;

let exams = [], src = null; // src: { bytes, name, an, grays, file, choices }
let shown = ''; // ekrandaki sınavın kimliği ve anahtarı: aynıysa yazılmakta olan anahtar ve filigran silinmez
let reading = 0; // son başlatılan PDF okuması (daha yavaş biten eski okuma yenisinin yerine geçmesin)
let writeArmed = false;

async function loadExams() {
  exams = (await DB.all('sinav')).sort((a, b) => String(b.tarih || '').localeCompare(String(a.tarih || '')) || b.id - a.id);
  const sel = $('kt-exam'), keep = sel.value;
  sel.textContent = '';
  if (!exams.length) sel.append(new Option('Önce "Sınavlar" sekmesinde sınav oluşturun', ''));
  for (const e of exams) sel.append(new Option(`${e.ad}${e.tarih ? ' · ' + new Date(e.tarih).toLocaleDateString('tr-TR') : ''} (${e.n} soru)`, String(e.id)));
  if (keep && exams.some((e) => String(e.id) === keep)) sel.value = keep;
  const ex = exam();
  if (ex && izOf(ex) === shown) refresh(); else examChanged();
}
const izOf = (ex) => JSON.stringify([ex.id, ex.ad, ex.keyA || '', ex.books || 0, ex.choices]);
const exam = () => exams.find((e) => String(e.id) === $('kt-exam').value);

function examChanged() {
  const ex = exam(); shown = ex ? izOf(ex) : '';
  $('kt-key').value = ex ? ex.keyA || '' : '';
  DB.get('ayar', 'kurum').then((k) => { $('kt-wm').value = [k && k.ad, ex && ex.ad].filter(Boolean).join(' · '); }).catch(() => {});
  if (ex) $('kt-books').value = ex.books === 4 ? '4' : '2';
  writeArmed = false; $('kt-write').textContent = 'Anahtarları sınava yaz';
  // şıklar PDF'te sınavın şık sayısına göre aranır: şık sayısı farklı bir sınava geçilince PDF yeniden incelenir
  if (ex && src && src.choices !== ex.choices) { const f = src.file; src = null; refresh(); openPdf(f).catch((e) => { setProgress($('kt-progress'), null); fail(e); }); return; }
  refresh();
}

/** Anahtar sınava uygun mu: soru sayısı kadar ve yalnızca sınavdaki şıklar (fazla ya da eksik harf bütün kitapçık anahtarlarını kaydırır). */
const keyOk = (keyA, ex) => keyA.length === ex.n && !Array.from(keyA).some((ch) => LET.indexOf(ch) >= ex.choices);

/**
 * Karıştırmada kullanılacak ders aralıkları: sınavda yazılıysa onlar; yoksa PDF'te numaralaması 1'den yeniden başlayan
 * testler (her soru kendi testi içinde kalsın).
 */
function sectionsFor(ex, an) {
  if ((ex.sections || []).length) return ex.sections;
  return (an.tests || []).map(([from, to], k) => ({ name: `${k + 1}. test`, from, to }));
}

/** Kullanıcının "şıkları karıştırılmasın" dediği soru numaraları (A kitapçığına göre; "3, 7, 12-14"). */
function elleSabit() {
  const out = new Set();
  for (const part of String($('kt-keepq').value || '').split(/[,;\s]+/)) {
    const m = /^(\d{1,3})(?:-(\d{1,3}))?$/.exec(part.trim()); if (!m) continue;
    for (let q = +m[1]; q <= +(m[2] || m[1]) && q - +m[1] < 200; q++) out.add(q);
  }
  return out;
}
/** Plan ve anahtarları güncel seçeneklerle hesaplar. */
function current() {
  const ex = exam(); if (!ex || !src || !src.an.questions.length) return null;
  const an = src.an, n = ex.n, books = $('kt-books').value === '4' ? 4 : 2;
  const byNo = new Map(an.questions.map((q, i) => [i, q]));
  const plan = makePlan({
    n, choices: ex.choices, books, seed: `${ex.id}|${$('kt-seed').value || 1}`,
    groups: an.groups, sections: sectionsFor(ex, an), shuffleQ: $('kt-q').checked, shuffleC: $('kt-c').checked,
    canShuffle: (q) => { const x = byNo.get(q); return !!(x && x.choices && !x.keep && !elleSabit().has(q + 1)); },
  });
  const keyA = keyClean($('kt-key').value), keys = {};
  for (const L in plan) keys[L] = keyOk(keyA, ex) ? keyFor(plan[L], keyA) : '';
  return { ex, an, n, books, plan, keys, keyA, secs: sectionsFor(ex, an) };
}

function refresh() {
  const ex = exam(), keyA = keyClean($('kt-key').value);
  $('kt-key-info').textContent = ex ? `${keyA.length} / ${ex.n} cevap${keyA.length && keyA.length !== ex.n ? ' — anahtar soru sayısıyla aynı uzunlukta olmalı' : keyA && !keyOk(keyA, ex) ? ` — sınav ${ex.choices} şıklı; anahtarda ${LET[ex.choices - 1]} şıkkından sonraki harf olamaz` : ''}` : '';
  const warn = $('kt-warn'); warn.textContent = '';
  const add = (t, bilgi) => { const li = document.createElement('li'); li.textContent = t; if (bilgi) li.className = 'is-info'; warn.append(li); };
  const c = current();
  $('kt-make').disabled = !c || c.an.questions.length !== c.n || (c.an.eksik || []).length > 0;
  $('kt-write').disabled = !c || c.an.questions.length !== c.n || !c.keys.A;
  $('kt-keys').textContent = ''; $('kt-keys-wrap').hidden = !c || !c.keys.A;
  if (!src) return;
  const an = src.an;
  an.warnings.forEach(add);
  if (c) add(`Bu ayarların plan kodu: ${planKod(c)}.${ex && ex.planKod ? ` Sınavdaki anahtarlar ${ex.planKod} koduyla yazıldı${ex.planKod !== planKod(c) ? ' (farklı: ekrandaki ayarlar sınavdaki anahtarlarla aynı değil)' : ''}.` : ''} Basılmış kitapçığın sayfa altındaki "Plan" kodu sınavdakiyle aynı olmalı.`, !(ex && ex.planKod && ex.planKod !== planKod(c)));
  if (ex && an.questions.length && an.questions.length !== ex.n) add(`PDF'te ${an.questions.length} soru bulundu, sınav ${ex.n} soruluk. Sınavın soru sayısını ya da PDF'i düzeltin.`);
  if (ex && an.questions.length && an.questions[0].no !== 1) add(`İlk soru ${an.questions[0].no}. soru; kitapçıkta numaralar 1'den başlayacak.`);
  const tests = an.tests || [], span = (t) => t.map(([a, b]) => `${a}–${b}`).join(', ');
  if (tests.length) add(`PDF'te soru numaraları her testte 1'den başlıyor: ${tests.length} test bulundu (bütün kitapçıkta ${span(tests)}). Kitapçıklarda da her test 1'den numaralanır.`);
  if (ex && !(ex.sections || []).length && $('kt-q').checked) add(tests.length ? 'Sınavda ders aralığı yok: sorular PDF\'teki testlerin kendi içinde karıştırılır. Ders adlarını görmek için "Sınavlar" sekmesinde dersleri yazın.' : 'Sınavda ders aralığı yok: sorular bütün kitapçık içinde karıştırılır. Dersler varsa "Sınavlar" sekmesinde yazın.');
  else if (ex && tests.length && span(tests) !== span((ex.sections || []).map((x) => [x.from, x.to]))) add(`Sınavdaki ders aralıkları (${span(ex.sections.map((x) => [x.from, x.to]))}) PDF'teki testlerle uyuşmuyor. Basmadan önce "Sınavlar" sekmesindeki dersleri kontrol edin.`);
  if (c) {
    for (const L in c.plan) {
      const tr = document.createElement('tr'), a = document.createElement('td'), b = document.createElement('td');
      a.textContent = L; b.textContent = c.keys[L]; b.className = 'kp-mono'; tr.append(a, b); $('kt-keys').append(tr);
    }
  }
}

/* ---------- PDF'i oku ---------- */
async function openPdf(file) {
  showError($('kp-error'), null);
  const prog = $('kt-progress'), turn = ++reading, pdfjs = await getPdfJs();
  const bytes = new Uint8Array(await file.arrayBuffer());
  let doc;
  try { doc = await pdfjs.getDocument({ data: bytes.slice() }).promise; } catch { throw new Error('PDF açılamadı. Dosya bozuk ya da parola korumalı olabilir.'); }
  if (doc.numPages > 80) throw new Error('Soru kitapçığı en fazla 80 sayfa olabilir.');
  const pages = [], grays = [], SC = 1.5;
  for (let i = 1; i <= doc.numPages; i++) {
    setProgress(prog, (i - 1) / doc.numPages * 100, `Sayfa ${i} / ${doc.numPages} inceleniyor`);
    const pg = await doc.getPage(i), vp = pg.getViewport({ scale: 1 });
    if (pg.rotate % 360) throw new Error('Döndürülmüş sayfalı PDF desteklenmiyor. PDF\'i düz sayfalarla yeniden kaydedin.');
    const tc = await pg.getTextContent();
    const items = tc.items.filter((t) => t.str != null).map((t) => {
      const m = pdfjs.Util.transform(vp.transform, t.transform);
      return { str: t.str, x: m[4], y: m[5], w: t.width, size: Math.hypot(m[2], m[3]) || t.height };
    });
    pages.push({ w: vp.width, h: vp.height, items });
    const v2 = pg.getViewport({ scale: SC }), cv = document.createElement('canvas');
    cv.width = Math.ceil(v2.width); cv.height = Math.ceil(v2.height);
    const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    await pg.render({ canvasContext: ctx, viewport: v2 }).promise;
    const d = ctx.getImageData(0, 0, cv.width, cv.height).data, g = new Uint8Array(cv.width * cv.height);
    for (let k = 0; k < g.length; k++) g[k] = (d[k * 4] * 77 + d[k * 4 + 1] * 150 + d[k * 4 + 2] * 29) >> 8;
    grays.push({ g, w: cv.width, h: cv.height, cv });
    await tick();
  }
  if (turn !== reading) return;
  setProgress(prog, null);
  const ex = exam(), choices = ex ? ex.choices : 5, an = analyze(pages, choices);
  if (!an.questions.length && pages.every((p) => !p.items.some((t) => t.str.trim()))) an.warnings = ['PDF\'te metin yok (taranmış görüntü). Kitapçığı Word ya da dizgi programından PDF olarak kaydedin.'];
  // mürekkep sınırları: soru altındaki boşluğu kırp, şekilleri koru
  for (const q of an.questions) {
    q.parts = q.parts.map((p) => {
      const G = grays[p.page], [x0, x1] = an.colsX[p.col], b = inkBounds(G.g, G.w, G.h, SC, p, x0, x1, p.bottom >= an.pages[p.page].bottom - 1);
      return b ? { ...p, top: Math.min(p.top, b.top), bottom: b.bottom } : null;
    }).filter(Boolean);
    if (q.choices && q.parts.length === 1) {
      const last = q.choices.cells[q.choices.cells.length - 1]; last.bottom = Math.max(last.top + 4, q.parts[0].bottom);
      // görselli şık: şık kutusundaki mürekkepli satır yüksekliği metin satırlarından belirgin biçimde fazlaysa şekil,
      // grafik ya da resim vardır; hücre sınırı görseli kesebileceğinden şıklar karıştırılmaz
      if (!q.keep) {
        const G = grays[q.parts[0].page], [x0, x1] = an.colsX[q.parts[0].col];
        for (const cell of q.choices.cells) {
          const y0 = Math.max(0, Math.floor(cell.top * SC)), y1 = Math.min(G.h, Math.ceil(cell.bottom * SC)), a = Math.max(0, Math.floor(x0 * SC)), b = Math.min(G.w, Math.ceil(x1 * SC));
          let ink = 0; for (let y = y0; y < y1; y++) { const r = y * G.w; for (let x = a; x < b; x++) if (G.g[r + x] < 160) { ink++; break; } }
          if (ink > (cell.textH || 0) * SC * 1.6 + 8) { q.keep = true; q.keepWhy = 'görselli şık'; break; }
        }
      }
    } else q.choices = null;
  }
  // kapak açıklaması: ilk sorunun üstünde mürekkep varsa
  const q1 = an.questions[0];
  if (q1 && q1.parts[0] && q1.parts[0].page === 0) {
    const G = grays[0], top = an.pages[0].top, bot = q1.parts[0].top - 2;
    an.cover = bot - top > 12 ? inkBounds(G.g, G.w, G.h, SC, { top, bottom: bot }, an.colsX[0][0], an.colsX[an.colsX.length - 1][1]) : null;
  }
  src = { bytes, name: file.name, an, grays, file, choices };
  const okC = an.questions.filter((q) => q.choices && !q.keep).length, neden = {};
  for (const q of an.questions) if (q.keep) neden[q.keepWhy || 'sıralı şık'] = (neden[q.keepWhy || 'sıralı şık'] || 0) + 1;
  $('kt-info').textContent = an.questions.length
    ? `${file.name}: ${pages.length} sayfa, ${an.cols} sütun, ${an.questions.length} soru bulundu. Şıkları karıştırılabilen soru: ${okC}.${Object.keys(neden).length ? ` Şıkları korunan: ${Object.entries(neden).map(([k, v]) => `${v} ${k}`).join(', ')}.` : ''}${an.groups.length ? ` Birlikte kalacak soru grubu: ${an.groups.map((g) => g.join('–')).join(', ')}.` : ''}`
    : `${file.name}: soru bulunamadı.`;
  drawPreview();
  refresh();
}

function drawPreview() {
  const box = $('kt-preview'); box.textContent = '';
  if (!src || !src.an.questions.length) { $('kt-preview-box').hidden = true; return; }
  $('kt-preview-box').hidden = false;
  const SC = 1.5;
  src.grays.forEach((G, pi) => {
    const c = document.createElement('canvas'); c.width = Math.round(G.w / 2); c.height = Math.round(G.h / 2);
    const x = c.getContext('2d'); x.drawImage(G.cv, 0, 0, c.width, c.height);
    const s = SC / 2;
    for (const q of src.an.questions) {
      q.parts.forEach((p) => {
        if (p.page !== pi) return;
        const [x0, x1] = src.an.colsX[p.col];
        x.strokeStyle = 'rgba(29,78,216,.85)'; x.lineWidth = 1.5; x.strokeRect(x0 * s, p.top * s, (x1 - x0) * s, (p.bottom - p.top) * s);
        x.fillStyle = 'rgba(29,78,216,.9)'; x.font = 'bold 11px sans-serif'; x.fillText(String(q.no), x0 * s + 2, p.top * s + 11);
        if (q.choices && !q.keep) { x.strokeStyle = 'rgba(21,128,61,.8)'; for (const cell of q.choices.cells) { x.beginPath(); x.moveTo(x0 * s + 14, cell.top * s); x.lineTo(x1 * s - 2, cell.top * s); x.stroke(); } }
      });
    }
    c.setAttribute('role', 'img'); c.setAttribute('aria-label', `${pi + 1}. sayfa ve bulunan sorular`);
    box.append(c);
  });
}

/* ---------- kitapçık PDF'leri ---------- */
async function bookletPdf(PDFLib, srcDoc, fonts, c, L, title, cover, opt = {}) {
  const { PDFDocument, rgb, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } = PDFLib;
  const doc = await PDFDocument.create(); doc.registerFontkit(window.fontkit);
  doc.setProducer('4D1A Optik Okuma'); doc.setCreator('araclar.4d1a.com'); doc.setTitle(`${title} - ${L} kitapçığı`);
  const reg = await doc.embedFont(fonts.regular, { subset: true }), bold = await doc.embedFont(fonts.bold, { subset: true });
  const an = c.an, P0 = an.pages[0], W = P0.w, H = P0.h;
  const embeds = await doc.embedPages(srcDoc.getPages());
  const TOP = 58, BOT = H - 36, colsX = an.colsX, GAP = 9;
  const ink = rgb(0.1, 0.12, 0.16), white = rgb(1, 1, 1);
  let pg = null, col = 0, y = TOP, pageNo = 0, pageTop = TOP;
  const layout = (copy) => {
    pageNo = 0;
    const newPage = () => {
      pg = doc.addPage([W, H]); pageNo++; col = 0; y = TOP; pageTop = TOP;
      const bw = 74;
      // uzun sınav adı kitapçık kutusuna binmesin: önce küçülür, yine sığmazsa kısalır
      const room = W - 2 * colsX[0][0] - bw - 10; let ts = 10.5, tt = title;
      while (ts > 8 && bold.widthOfTextAtSize(tt, ts) > room) ts -= 0.5;
      while (tt.length > 1 && bold.widthOfTextAtSize(tt, ts) > room) tt = `${tt.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
      pg.drawText(tt, { x: colsX[0][0], y: H - 34, size: ts, font: bold, color: ink });
      pg.drawRectangle({ x: W - colsX[0][0] - bw, y: H - 44, width: bw, height: 26, borderColor: ink, borderWidth: 1.2 });
      pg.drawText(`${L} KİTAPÇIĞI`, { x: W - colsX[0][0] - bw + (bw - bold.widthOfTextAtSize(`${L} KİTAPÇIĞI`, 10)) / 2, y: H - 35, size: 10, font: bold, color: ink });
      pg.drawRectangle({ x: colsX[0][0], y: H - 50, width: W - 2 * colsX[0][0], height: 0.8, color: ink });
      const t = String(pageNo); pg.drawText(t, { x: (W - reg.widthOfTextAtSize(t, 9)) / 2, y: 18, size: 9, font: reg, color: ink });
      if (opt.kod) pg.drawText(`Plan ${opt.kod}`, { x: colsX[0][0], y: 18, size: 7.5, font: reg, color: ink });
      if (copy) {
        // numaralı kopya: altta küçük kod + üst çizginin altında ve alt kenarda mikro yazı (kırpılsa da büyüteçle okunur)
        const ct = `Kopya ${copy}`; pg.drawText(ct, { x: W - colsX[0][0] - reg.widthOfTextAtSize(ct, 7.5), y: 18, size: 7.5, font: reg, color: ink });
        const unit = `${copy} · `, uw = reg.widthOfTextAtSize(unit, 2.1), reps = Math.max(1, Math.floor((W - 2 * colsX[0][0]) / uw));
        const micro = unit.repeat(reps);
        pg.drawText(micro, { x: colsX[0][0], y: H - 53.2, size: 2.1, font: reg, color: rgb(0.45, 0.47, 0.5) });
        pg.drawText(micro, { x: colsX[0][0], y: 30, size: 2.1, font: reg, color: rgb(0.45, 0.47, 0.5) });
      }
    };
    const nextCol = () => { if (++col >= colsX.length) newPage(); else y = pageTop; };
    // bir kaynak bölgeyi (sayfa, sütun, üst–alt) hedef sütuna çizer; masks: [{ box, label }]
    const place = (page, cx, top, bottom, masks = []) => {
      const [sx0, sx1] = an.colsX[cx], hh = bottom - top, avail = BOT - pageTop;
      const s = hh > avail ? avail / hh : 1;
      if (y + hh * s > BOT + 0.5 && y > pageTop) nextCol();
      const [tx0] = colsX[col], tw = Math.min(sx1 - sx0, colsX[col][1] - tx0), ty = H - y - hh * s, srcH = an.pages[page].h;
      pg.pushOperators(pushGraphicsState(), rectangle(tx0, ty, tw * s, hh * s), clip(), endPath());
      pg.drawPage(embeds[page], { x: tx0 - sx0 * s, y: ty - (srcH - bottom) * s, xScale: s, yScale: s });
      pg.pushOperators(popGraphicsState());
      for (const { box, label, left } of masks) {
        const bx = tx0 + (box.x0 - sx0) * s, by = ty + (bottom - box.bottom) * s;
        pg.drawRectangle({ x: bx, y: by, width: (box.x1 - box.x0) * s, height: (box.bottom - box.top) * s, color: white });
        // yeni etiket maskenin sağ kenarına yaslanır (uzun numara sola, kenar boşluğuna taşar); yine sığmazsa küçülür
        const mw = (box.x1 - box.x0) * s, room = left ? mw - 1 : mw + box.size * s * 0.9, base = ty + (bottom - (box.bottom - 0.5 - box.size * 0.28)) * s;
        let size = box.size * s * 0.92; const w0 = bold.widthOfTextAtSize(label, size); if (w0 > room) size *= room / w0;
        const lw = bold.widthOfTextAtSize(label, size);
        pg.drawText(label, { x: lw > mw && !left ? bx + mw - lw - 0.3 : bx + 0.3, y: base, size, font: bold, color: ink });
      }
      y += hh * s;
    };
    const heightOf = (blocks) => blocks.reduce((t, b) => t + (b.bottom - b.top), 0);
    newPage();
    // kapak açıklaması: asıl PDF'te ilk sorunun üstündeki bölüm
    const q1 = an.questions[0], p1 = q1.parts[0];
    if (cover && an.cover && p1.page === 0) {
      const ys = an.cover;
      const [x0] = an.colsX[0], x1 = an.colsX[an.colsX.length - 1][1], hh = ys.bottom - ys.top, ty = H - y - hh, srcH = an.pages[0].h;
      pg.pushOperators(pushGraphicsState(), rectangle(x0, ty, x1 - x0, hh), clip(), endPath());
      pg.drawPage(embeds[0], { x: 0, y: ty - (srcH - ys.bottom) });
      pg.pushOperators(popGraphicsState());
      y += hh + 6; pageTop = y;
    }
    const secs = c.secs || [], secOf = (i) => secs.findIndex((s) => i + 1 >= s.from && i + 1 <= s.to);
    let lastSec = -2;
    const p = c.plan[L];
    p.q.forEach((orig, i) => {
      // PDF'te numaralama her testte 1'den başlıyorsa kitapçıkta da öyle (ÖSYM ve yayınevi kitapçıkları gibi)
      const sx0 = secOf(i), q = an.questions[orig], label = `${(an.tests || []).length && sx0 >= 0 ? i + 2 - secs[sx0].from : i + 1}.`;
      const blocks = [], n0 = parseInt(label, 10);
      // bağlı soru grubunun giriş satırı ("30 - 31. soruları …"): yeni numaralar
      const introMask = q.intro ? [{ box: q.intro.box, label: `${n0}${q.intro.ve ? ' ve ' : ' - '}${n0 + q.intro.span}${q.intro.dot ? '.' : ''}`, left: true }] : [];
      const firstMasks = [...introMask, ...(q.num ? [{ box: q.num, label }] : [])];
      if (q.choices) {
        const part = q.parts[0], cells = q.choices.cells;
        blocks.push({ page: part.page, col: part.col, top: part.top, bottom: cells[0].top, masks: firstMasks });
        p.c[i].forEach((oc, j) => { const cell = cells[oc]; blocks.push({ page: part.page, col: part.col, top: cell.top, bottom: cell.bottom, masks: cell.box ? [{ box: cell.box, label: `${LET[j]})` }] : [] }); });
      } else q.parts.forEach((part, k) => blocks.push({ ...part, masks: k === 0 ? firstMasks : [] }));
      // ders başlığı: her ders yeni sayfadan başlar
      const sx = secOf(i);
      let head = 0;
      if (secs.length && sx !== lastSec && sx >= 0) {
        if (lastSec !== -2 && (y > pageTop || col > 0)) newPage();
        head = 22; lastSec = sx;
      }
      const need = head + heightOf(blocks);
      if (y + need > BOT && y > pageTop && need <= BOT - TOP) nextCol();
      if (head) {
        const name = secs[sx].name.toLocaleUpperCase('tr-TR');
        pg.drawText(name, { x: colsX[col][0], y: H - y - 13, size: 11.5, font: bold, color: ink });
        y += head;
      }
      for (const b of blocks) place(b.page, b.col, b.top, b.bottom, b.masks);
      y += GAP;
    });
  };
  const copies = opt.copies && opt.copies.length ? opt.copies : [''];
  for (const copy of copies) {
    const first = doc.getPageCount();
    layout(copy);
    // çift yüz baskıda kopyalar aynı kâğıda düşmesin
    if (copies.length > 1 && (doc.getPageCount() - first) % 2) doc.addPage([W, H]);
    if (opt.wm) for (let k = first; k < doc.getPageCount(); k++) watermark(doc.getPage(k), opt.wm, reg, W, H, PDFLib);
  }
  return doc.save();
}

/** Görünür filigran: sayfa ortasında çapraz, açık gri, saydam (öğrenci adı içermez). */
function watermark(page, text, font, W, H, { rgb, degrees }) {
  const th = Math.atan2(H, W), diag = Math.hypot(W, H);
  let size = 54; const w0 = font.widthOfTextAtSize(text, size); if (w0 > diag * 0.78) size *= diag * 0.78 / w0;
  const w = font.widthOfTextAtSize(text, size), cx = W / 2, cy = H / 2, c = Math.cos(th), s = Math.sin(th), hh = size * 0.35;
  page.drawText(text, { x: cx - (w / 2) * c + hh * s, y: cy - (w / 2) * s - hh * c, size, font, color: rgb(0.45, 0.47, 0.52), opacity: 0.13, rotate: degrees(th * 180 / Math.PI) });
}

/* ---------- basım kaydı ---------- */
const LOG = 'basim:';
async function logs() { return (await DB.all('ayar')).filter((x) => String(x.id).startsWith(LOG)).sort((a, b) => String(b.tarih).localeCompare(String(a.tarih))); }
const code = (L, n) => `${L}-${String(n).padStart(3, '0')}`;
async function sha(bytes) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)); return Array.from(h.slice(0, 6), (b) => b.toString(16).padStart(2, '0')).join(''); }

async function renderLog() {
  // önce veri, sonra temizleme: iç içe iki çağrıda satırlar iki kez yazılmaz
  const list = await logs(), tb = $('kt-log'); tb.textContent = '';
  if (!list.length) { const tr = document.createElement('tr'), td = document.createElement('td'); td.colSpan = 6; td.className = 'kp-muted'; td.textContent = 'Henüz basım yok.'; tr.append(td); tb.append(tr); return; }
  for (const r of list) {
    const tr = document.createElement('tr');
    const cells = [new Date(r.tarih).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' }), r.sinavAd,
      Object.entries(r.kitapcik).map(([L, x]) => (x ? `${code(L, x[0])}…${code(L, x[1])}` : L)).join(', '), r.filigran || '–', r.not || '–',
      Object.entries(r.ozet || {}).map(([L, h]) => `${L}: ${h}`).join(' ')];
    cells.forEach((t, i) => { const td = document.createElement('td'); td.textContent = t; if (i === 5) td.className = 'kp-mono'; tr.append(td); });
    tb.append(tr);
  }
}

async function findCopy() {
  const m = /^\s*([A-D])\s*-?\s*(\d{1,4})\s*$/i.exec($('kt-find').value), out = $('kt-find-out');
  if (!m) { out.textContent = 'Kodu sayfada yazdığı gibi girin, örneğin B-017.'; return; }
  const L = m[1].toUpperCase(), n = +m[2];
  const hits = (await logs()).filter((r) => r.kitapcik[L] && n >= r.kitapcik[L][0] && n <= r.kitapcik[L][1]);
  out.textContent = hits.length
    ? hits.map((r) => `${code(L, n)}: ${r.sinavAd}, ${new Date(r.tarih).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })} basımı (${code(L, r.kitapcik[L][0])}…${code(L, r.kitapcik[L][1])})${r.not ? ', not: ' + r.not : ''}.`).join(' ')
    : `${code(L, n)} kodlu kopya basım kaydında yok. Kod başka bir bilgisayarda basılmış ya da kayıt silinmiş olabilir.`;
}

/** Basılan kitapçıklar ile sınava yazılan anahtarların aynı plandan çıktığını denetlemek için planın izi. */
// planın izi yalnızca kitapçıkların yapısıdır (kitapçık sayısı, soru ve şık sırası); anahtar içermez. Böylece A anahtarı
// meşru biçimde düzeltildiğinde aynı yapı "farklı plan" sayılmaz, B/C/D anahtarları aynı plandan yeniden hesaplanır.
const planIzi = (c) => JSON.stringify({ books: c.books, plan: c.plan });
/** Basım kaydındaki iz ile ekrandaki plan aynı yapıda mı (eski kayıtlarda iz anahtarı da içerir: yalnızca yapı karşılaştırılır). */
const ayniPlan = (iz, c) => { try { const o = JSON.parse(iz); return JSON.stringify({ books: o.books, plan: o.plan }) === planIzi(c); } catch { return false; } };
const ayarOzeti = (r) => `karıştırma numarası ${r.karistirma || '1'}, ${r.ozet && r.ozet.kitapcik ? r.ozet.kitapcik : Object.keys(r.kitapcik || {}).length} kitapçık`;
/** Planın kısa kodu (FNV-1a, 6 onaltılık hane): kitapçık sayfalarının altına basılır, sınav kaydına yazılır; sekreter
 * elindeki kitapçığın alt bilgisindeki kodu Kitapçık sekmesindeki kodla karşılaştırarak yanlış basımı yakalar. */
const planKod = (c) => { let h = 0x811c9dc5; for (const ch of planIzi(c)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).toUpperCase().padStart(8, '0').slice(0, 6); };
const siraIzi = (ex, c) => JSON.stringify(Object.fromEntries(Object.keys(c.plan).filter((L) => L !== 'A').map((L) => [L, (ex.sira || {})[L] || null])));
async function makeBooklets() {
  const c = current(); if (!c) return;
  showError($('kp-error'), null);
  // basım, anahtarları da aynı plandan sınava yazar (tek kaynak). Sınavın okunmuş kâğıtları varsa önce onay istenir.
  if (!c.keys.A) throw new Error('Önce A kitapçığının cevap anahtarını yazın; basım anahtarları sınava kendisi yazar.');
  if (!$('kt-telif').checked) throw new Error('Basmadan önce soru kitapçığını çoğaltma hakkınız olduğunu onaylayın.');
  // aynı sınav için daha önce farklı ayarla basım yapıldıysa kesin engel: ilk basımın kitapçıkları dağıtılmış olabilir,
  // yeni plan anahtarları değiştirirse o kitapçıklar sessizce yanlış puanlanır. Aynı ayarla yeniden basım serbesttir.
  const son = (await logs()).filter((r) => r.sinavId === c.ex.id && r.plan).sort((a, b) => (a.tarih < b.tarih ? 1 : -1))[0];
  if (son && !ayniPlan(son.plan, c)) throw new Error(`Bu sınav için ${new Date(son.tarih).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })} tarihinde farklı soru ve şık sırasıyla kitapçık basıldı (o basımın ayarları: ${ayarOzeti(son)}; ayrıca soru/şık karıştırma ve korunan şıklar aynı olmalı). O kitapçıklar yanlış anahtarla puanlanmasın diye basım yapılmadı. Ek basım için ayarları o basımdakiyle aynı yapın. Önceki kitapçıkların hiçbiri dağıtılmadıysa ve ayarı gerçekten değiştirmek istiyorsanız yeni bir sınav açın (henüz kâğıt okunmadığı için sonuçlar bölünmez).`);
  const okunmus = (await DB.byExam(c.ex.id)).length;
  if (okunmus && c.ex.sira && siraIzi(c.ex, c) !== JSON.stringify(Object.fromEntries(Object.keys(c.plan).filter((L) => L !== 'A').map((L) => [L, c.plan[L]])))
    && !window.confirm(`Bu sınavın ${okunmus} okunmuş kâğıdı var ve bu ayarlar sınavdaki anahtarlardan farklı. Basım yeni anahtarları sınava yazacak, okunmuş kâğıtlar yeni anahtarla yeniden puanlanacak. Devam edilsin mi?`)) return;
  const PDFLib = await getPdfLib();
  await loadScript(`${VENDOR}pdf-lib-fontkit@1.1.1/fontkit.umd.min.js`);
  const fonts = await loadFonts();
  let srcDoc;
  try { srcDoc = await PDFLib.PDFDocument.load(src.bytes, { ignoreEncryption: false }); } catch { throw new Error('PDF düzenlenemiyor (parola korumalı olabilir).'); }
  const files = {}, base = ascii(c.ex.ad), prog = $('kt-progress');
  const Ls = Object.keys(c.plan);
  const nCopies = Math.max(0, Math.min(1000, parseInt($('kt-copies').value, 10) || 0));
  const wm = $('kt-wm-on').checked ? $('kt-wm').value.trim() : '';
  // kopya numaraları aynı sınavın önceki basımlarından devam eder (yeniden basımda kod çakışmaz)
  const prev = (await logs()).filter((r) => r.sinavId === c.ex.id), range = {}, ozet = {};
  for (const L of Ls) {
    const last = Math.max(0, ...prev.map((r) => (r.kitapcik[L] ? r.kitapcik[L][1] : 0)));
    range[L] = nCopies ? [last + 1, last + nCopies] : null;
  }
  for (let k = 0; k < Ls.length; k++) {
    const L = Ls[k];
    setProgress(prog, k / Ls.length * 100, `${L} kitapçığı hazırlanıyor${nCopies ? ` (${nCopies} kopya)` : ''}`); await tick();
    const copies = range[L] ? Array.from({ length: nCopies }, (_, i) => code(L, range[L][0] + i)) : [];
    const bytes = await bookletPdf(PDFLib, srcDoc, fonts, c, L, c.ex.ad, $('kt-cover').checked, { wm, copies, kod: planKod(c) });
    files[`${base}-${L}-kitapcigi.pdf`] = bytes; ozet[L] = await sha(bytes);
  }
  const rows = ['Kitapcik;Cevap anahtari', ...Ls.map((L) => `${L};${c.keys[L] || ''}`)];
  files['cevap-anahtarlari.csv'] = strToU8('\uFEFF' + rows.join('\r\n'));
  const map = [['Soru', ...Ls.map((L) => `${L} kitapcigi: A'daki soru`)].join(';')];
  for (let i = 0; i < c.n; i++) map.push([i + 1, ...Ls.map((L) => c.plan[L].q[i] + 1)].join(';'));
  files['soru-eslesmesi.csv'] = strToU8('\uFEFF' + map.join('\r\n'));
  setProgress(prog, null);
  await DB.put('ayar', { id: `${LOG}${Date.now()}`, sinavId: c.ex.id, sinavAd: c.ex.ad, tarih: new Date().toISOString(), kitapcik: range, filigran: wm, not: $('kt-note').value.trim(), karistirma: $('kt-seed').value || '1', ozet, plan: planIzi(c), telifOnay: true });
  await renderLog();
  await saveKeys(c);
  downloadBlob(new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' }), `${base}-kitapciklar.zip`);
  status(`${Ls.length} kitapçık indirildi (${Ls.join(', ')})${nCopies ? `, her birinden ${nCopies} numaralı kopya` : ''}. Basım kayda yazıldı, anahtarlar sınava yazıldı. Basmadan önce her kitapçığı açıp kontrol edin.`);
}

/** Planın anahtarlarını ve soru eşlemesini sınava yazar. */
async function saveKeys(c) {
  // sınav bu sekme açıkken başka sekmede düzenlenmiş olabilir: yalnızca kitapçık alanları güncel kayda yazılır
  const son = await DB.get('sinav', c.ex.id); if (!son) throw new Error('Sınav bulunamadı; silinmiş olabilir.');
  if (son.n !== c.n || son.choices !== c.ex.choices) { await loadExams(); throw new Error('Sınavın soru ya da şık sayısı değişmiş. Anahtarlar yazılmadı; kitapçığı yeniden hazırlayın.'); }
  const ex = { ...son, booklet: true, books: c.books, keyA: c.keyA, sira: {}, planKod: planKod(c) };
  for (const L of 'BCD') { if (c.plan[L]) ex[`key${L}`] = c.keys[L]; else delete ex[`key${L}`]; }
  for (const L in c.plan) if (L !== 'A') ex.sira[L] = c.plan[L];
  await DB.put('sinav', ex);
  await loadExams();
  window.dispatchEvent(new CustomEvent('kp-reload'));
  return ex;
}
async function writeKeys() {
  const c = current(); if (!c || !c.keys.A) return;
  const count = (await DB.byExam(c.ex.id)).length;
  if (count && !writeArmed) {
    writeArmed = true; $('kt-write').textContent = `Evet, yaz (${count} okunmuş kâğıt yeni anahtarla puanlanır)`;
    status('Bu sınavın okunmuş kâğıtları var. Anahtarlar değişirse sonuçlar yeni anahtarla yeniden hesaplanır. Onaylamak için düğmeye bir kez daha basın.');
    return;
  }
  writeArmed = false; $('kt-write').textContent = 'Anahtarları sınava yaz';
  // bu sınav için kitapçık basıldıysa, yazılacak anahtarlar son basımın planıyla aynı olmalı
  const son = (await logs()).filter((r) => r.sinavId === c.ex.id && r.plan).sort((a, b) => (a.tarih < b.tarih ? 1 : -1))[0];
  if (son && !ayniPlan(son.plan, c)) {
    // kesin engel: basılmış kitapçıklarla uyuşmayan anahtar hiçbir onayla yazılmaz. Ayarlar değiştiyse kitapçıklar
    // yeniden basılır; basım anahtarları da kendisi yazar.
    throw new Error(`Ekrandaki ayarlar ${new Date(son.tarih).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })} basımındaki kitapçıklardan farklı (karıştırma numarası, soru/şık karıştırma, kitapçık sayısı ya da A anahtarı). Anahtar yazılmadı. Ayarları basımdakiyle aynı yapın ya da kitapçıkları bu ayarlarla yeniden basın; basım anahtarları sınava kendisi yazar.`);
  }
  const ex = await saveKeys(c);
  status(`${ex.ad}: ${Object.keys(c.plan).join(', ')} anahtarları sınava yazıldı. Soru ve kazanım analizinde bütün kitapçıklar A sırasına çevrilerek birlikte değerlendirilir.`);
}

/* ---------- olaylar ---------- */
createDropzone({ el: $('kt-drop'), accept: 'application/pdf,.pdf', multiple: false, onFiles: (f) => openPdf(f[0]).catch((e) => { setProgress($('kt-progress'), null); fail(e); }) });
$('kt-exam').addEventListener('change', examChanged);
for (const id of ['kt-books', 'kt-seed', 'kt-q', 'kt-c', 'kt-key', 'kt-keepq']) $(id).addEventListener(id === 'kt-key' ? 'input' : 'change', () => { writeArmed = false; $('kt-write').textContent = 'Anahtarları sınava yaz'; refresh(); });
$('kt-make').addEventListener('click', () => makeBooklets().catch((e) => { setProgress($('kt-progress'), null); fail(e); }));
$('kt-write').addEventListener('click', () => writeKeys().catch(fail));
$('tab-kitapcik').addEventListener('click', () => { loadExams().catch(fail); renderLog().catch(fail); });
$('kt-find-btn').addEventListener('click', () => findCopy().catch(fail));
$('kt-find').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); findCopy().catch(fail); } });
for (const ev of ['kp-reload', 'kp-exam-saved']) window.addEventListener(ev, () => loadExams().catch(fail));
loadExams().catch(() => {});
