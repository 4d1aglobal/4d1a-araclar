// Optik Okuma — cevap kâğıdı üretir, taranan PDF/resimleri tarayıcıda okur, doğru/yanlış/boş ve net hesaplar.
// Hiçbir veri ağa gitmez; pdf.js aynı origin'deki vendor/ klasöründen yüklenir.
import { createDropzone, setProgress, downloadBlob, showError, friendlyError, getPdfJs, tick } from '../assets/js/ba.js';
import * as O from './logic.js';
import { makeCanvas, drawForm, formPdf, toBlob, rng, sample } from './form.js';

const $ = (id) => document.getElementById(id);
const cfg = { n: 40, choices: 5, title: '' };
let sheets = [], seq = 0, selId = null, demoKey = null, busy = false;

/* ---- ayarlar ve önizleme ---- */
function readCfg() {
  cfg.n = Math.max(5, Math.min(100, parseInt($('opt-n').value, 10) || 40));
  cfg.choices = Number($('opt-choices').value);
  cfg.title = $('opt-title').value.trim();
  drawForm($('preview').getContext('2d'), cfg.n, cfg.choices, cfg.title, 3);
  keyInfo();
}
const keyStr = () => $('opt-key').value.toUpperCase().replace(/[^A-E-]/g, '');
function keyInfo() {
  const k = keyStr(), cnt = k.replace(/-/g, '').length;
  $('key-info').textContent = k.length
    ? `${k.length} soru girildi${k.length !== cnt ? ` (${k.length - cnt} iptal)` : ''}. Kâğıttaki soru sayısı: ${cfg.n}.`
    : 'Anahtar girilmeden kâğıtlar okunur ama doğru, yanlış ve net hesaplanmaz.';
  render();
}

/* ---- okuma ---- */
function grayOf(c) {
  const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data, g = new Uint8Array(c.width * c.height);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
  return g;
}
async function addPage(c, label, isSample) {
  const g = grayOf(c), r = O.readPage(g, c.width, c.height, { n: cfg.n, choices: cfg.choices });
  const s = { id: ++seq, label, sample: !!isSample, ok: r.ok, error: r.error, w: c.width, h: c.height };
  if (r.ok) {
    Object.assign(s, { n: r.n, choices: r.choices, answers: r.answers, no: r.no, H: r.H });
    if ($('opt-firstkey').checked && !isSample) {
      $('opt-key').value = r.answers.map((a) => (a.pick >= 0 ? O.LET[a.pick] : '-')).join('');
      $('opt-firstkey').checked = false; demoKey = null; keyInfo();
      return 'key';
    }
    const cr = O.crop(g, c.width, c.height, r.H, { x: O.NAME.x + 0.6, y: O.NAME.y + 3.6, w: O.NAME.w - 1.2, h: O.NAME.h - 4.2 }, 4);
    const nc = makeCanvas(cr.w, cr.h), id = nc.getContext('2d').createImageData(cr.w, cr.h);
    for (let i = 0; i < cr.g.length; i++) { id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = cr.g[i]; id.data[i * 4 + 3] = 255; }
    nc.getContext('2d').putImageData(id, 0, 0); s.name = nc.toDataURL('image/png');
  }
  s.img = URL.createObjectURL(await toBlob(c, 'image/jpeg', 0.72));
  sheets.push(s);
  return s;
}
async function readFiles(files) {
  if (busy || !files.length) return;
  busy = true; showError($('error'), null);
  if (sheets.some((s) => s.sample)) clearDemo();
  let done = 0, keyRead = false; const bad = [];
  try {
    for (const file of files) {
      const isPdf = /pdf$/i.test(file.type) || /\.pdf$/i.test(file.name);
      if (isPdf) {
        let doc;
        try {
          const pdfjs = await getPdfJs();
          doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
        } catch (err) {
          const t = String(err && (err.name + ' ' + err.message));
          bad.push(/Password|encrypted/i.test(t) ? `"${file.name}" şifreli; şifresiz bir kopyasını yükleyin.` : `"${file.name}" açılamadı; dosya bozuk ya da geçerli bir PDF değil.`);
          continue;
        }
        for (let p = 1; p <= doc.numPages; p++) {
          setProgress($('progress'), (p - 1) / doc.numPages * 100, `${file.name}: sayfa ${p} / ${doc.numPages} okunuyor…`);
          await tick();
          const page = await doc.getPage(p), v0 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: 1800 / Math.max(v0.width, v0.height) });
          const c = makeCanvas(Math.round(vp.width), Math.round(vp.height)), ctx = c.getContext('2d', { willReadFrequently: true });
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          if (await addPage(c, `${file.name} · s.${p}`) === 'key') keyRead = true;
          page.cleanup(); done++; render();
        }
        await doc.destroy();
      } else {
        let bmp;
        try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { bad.push(`"${file.name}" açılamadı; PDF, JPG ya da PNG yükleyin.`); continue; }
        setProgress($('progress'), 50, `${file.name} okunuyor…`); await tick();
        const sc = Math.min(1, 2000 / Math.max(bmp.width, bmp.height)), c = makeCanvas(Math.round(bmp.width * sc), Math.round(bmp.height * sc)), ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(bmp, 0, 0, c.width, c.height);
        if (await addPage(c, file.name) === 'key') keyRead = true;
        done++; render();
      }
    }
    $('status').textContent = `${done} sayfa okundu.${keyRead ? ' İlk sayfa cevap anahtarı olarak alındı.' : ''}`;
    if (bad.length) showError($('error'), bad.join(' '));
  } catch (err) {
    console.error(err);
    showError($('error'), friendlyError(err));
  }
  setProgress($('progress'), null);
  busy = false; render();
}

/* ---- tablo ---- */
const flagsOf = (s) => (s.ok ? s.answers.filter((a) => a.st === 'supheli' || a.st === 'cift').length : 0);
const fmt = (x) => (Math.round(x * 100) / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ansStr = (s) => s.answers.map((a) => (a.pick >= 0 ? O.LET[a.pick] : a.pick === -2 ? '*' : '-')).join('');
function render() {
  const k = keyStr(), pen = Number($('opt-penalty').value), tb = $('rows'); tb.textContent = '';
  const nets = []; let fl = 0, okN = 0;
  sheets.forEach((s, i) => {
    const tr = document.createElement('tr'); if (s.id === selId) tr.className = 'is-sel';
    tr.tabIndex = 0;
    const td = (t, cls) => { const e = document.createElement('td'); if (cls) e.className = cls; if (t !== undefined) e.textContent = t; tr.appendChild(e); return e; };
    td(i + 1, 'n'); td(s.label);
    const nm = td(); if (s.name) { const im = document.createElement('img'); im.src = s.name; im.alt = 'Kâğıttaki ad soyad'; nm.appendChild(im); }
    td(s.ok ? (s.no || '–') : '–', 'n');
    if (s.ok && k.length) { s.sc = O.score(s.answers, k, pen); td(s.sc.D, 'n'); td(s.sc.Y, 'n'); td(s.sc.B, 'n'); td(fmt(s.sc.net), 'n'); td(fmt(s.sc.puan), 'n'); nets.push(s.sc.net); }
    else { s.sc = null; for (let j = 0; j < 5; j++) td('–', 'n'); }
    const st = td(), pl = document.createElement('span'), f = flagsOf(s);
    if (!s.ok) { pl.className = 'oo-pill is-bad'; pl.textContent = 'Okunamadı'; } else if (f) { pl.className = 'oo-pill is-warn'; pl.textContent = `${f} soru kontrol`; fl++; } else { pl.className = 'oo-pill is-ok'; pl.textContent = 'Temiz'; }
    st.appendChild(pl); if (s.ok) okN++;
    const open = () => { selId = s.id; render(); showDetail(s); };
    tr.addEventListener('click', open);
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
    tb.appendChild(tr);
  });
  $('t-count').textContent = okN; $('t-flag').textContent = fl;
  $('t-avg').textContent = nets.length ? fmt(nets.reduce((a, b) => a + b, 0) / nets.length) : '–';
  $('t-max').textContent = nets.length ? fmt(Math.max(...nets)) : '–';
  $('results').hidden = sheets.length === 0;
  $('demo-note').hidden = !sheets.some((s) => s.sample);
  if (!sheets.some((s) => s.id === selId)) { $('detail').hidden = true; selId = null; }
}

/* ---- kâğıt ayrıntısı: işaretlerin kâğıt üzerinde gösterimi ve elle düzeltme ---- */
function showDetail(s) {
  $('detail').hidden = false; $('detail-title').textContent = `Kâğıt ayrıntısı: ${s.label}`;
  const c = $('detail-canvas'), im = new Image();
  im.onload = () => {
    const sc = Math.min(1, 1000 / s.w); c.width = Math.round(s.w * sc); c.height = Math.round(s.h * sc);
    const x = c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height);
    if (!s.ok) return;
    x.lineWidth = Math.max(2, c.width / 400);
    s.answers.forEach((a, q) => {
      for (let k = 0; k < s.choices; k++) {
        let col = null;
        if (a.st === 'cift' && a.sc[k] >= O.FILL) col = '#d93025';
        else if (a.st === 'supheli' && a.sc[k] >= O.MAYBE) col = '#e08a00';
        else if (a.pick === k) col = a.st === 'supheli' ? '#e08a00' : '#1f9d55';
        if (!col) continue;
        const b = O.bubble(q, k), p = O.project(s.H, b[0], b[1]), p2 = O.project(s.H, b[0] + O.ANS.r + 0.5, b[1]), r = Math.hypot(p2[0] - p[0], p2[1] - p[1]) * sc;
        x.strokeStyle = col; x.beginPath(); x.arc(p[0] * sc, p[1] * sc, r, 0, Math.PI * 2); x.stroke();
      }
    });
  };
  im.src = s.img;
  const fl = $('flags'); fl.textContent = '';
  if (!s.ok) { $('detail-info').textContent = s.error; $('detail-answers').textContent = ''; return; }
  const list = []; s.answers.forEach((a, q) => { if (a.st === 'supheli' || a.st === 'cift' || a.st === 'elle') list.push(q); });
  $('detail-info').textContent = list.length ? 'Aşağıdaki sorularda işaret net değil. Kâğıda bakıp doğru cevabı seçin; puan hemen güncellenir.' : 'Bu kâğıtta kontrol gerektiren soru yok.';
  for (const q of list) {
    const a = s.answers[q], d = document.createElement('div'); d.className = 'oo-flag';
    const t = document.createElement('label'); t.htmlFor = `fx-${s.id}-${q}`;
    t.textContent = `${q + 1}. soru · ${a.st === 'cift' ? 'çift işaret' : a.st === 'elle' ? 'elle düzeltildi' : 'soluk ya da silinti'}`;
    const sel = document.createElement('select'); sel.id = t.htmlFor;
    for (const [v, l] of [['-2', 'Geçersiz (yanlış say)'], ['-1', 'Boş'], ...O.LET.slice(0, s.choices).split('').map((ch, i) => [String(i), ch])]) {
      const op = document.createElement('option'); op.value = v; op.textContent = l; if (Number(v) === a.pick) op.selected = true; sel.appendChild(op);
    }
    sel.addEventListener('change', () => { a.pick = Number(sel.value); a.st = 'elle'; render(); showDetail(s); });
    d.append(t, sel); fl.appendChild(d);
  }
  $('detail-answers').textContent = ansStr(s).replace(/(.{5})/g, '$1 ');
}

/* ---- dışa aktarım ---- */
function rowsText(sep) {
  const q = (t) => { t = String(t); return /[;",\t\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const out = [['Sıra', 'Kaynak', 'Öğrenci No', 'Doğru', 'Yanlış', 'Boş', 'Net', 'Puan', 'Kontrol gereken soru', 'Cevaplar'].join(sep)];
  sheets.forEach((s, i) => {
    const sc = s.sc;
    out.push([i + 1, q(s.label), s.ok ? s.no : '', sc ? sc.D : '', sc ? sc.Y : '', sc ? sc.B : '', sc ? fmt(sc.net) : '', sc ? fmt(sc.puan) : '', s.ok ? flagsOf(s) : 'okunamadı', s.ok ? ansStr(s) : ''].join(sep));
  });
  return out.join('\r\n');
}

/* ---- örnek kâğıtlar ---- */
async function demo() {
  if (busy) return; busy = true;
  clearDemo();
  const R = rng(7); let key = ''; for (let i = 0; i < cfg.n; i++) key += O.LET[Math.floor(R() * cfg.choices)];
  if (!keyStr()) { demoKey = key; $('opt-key').value = key; } else key = keyStr().padEnd(cfg.n, 'A').replace(/-/g, 'A');
  const defs = [{ name: 'Elif Kaya', no: '1042', rot: 0.8, dx: 6, dy: -4, dbl: 17, seed: 11 }, { name: 'Mert Yıldız', no: '1057', rot: -1.1, dx: -5, dy: 8, faint: 9, erase: true, seed: 23 }, { name: 'Zeynep Arslan', no: '1063', rot: 180.6, dx: 3, dy: 5, seed: 35 }];
  for (let j = 0; j < defs.length; j++) await addPage(sample(cfg.n, cfg.choices, key, defs[j].seed, defs[j]).canvas, `Örnek kâğıt ${j + 1}`, true);
  $('status').textContent = 'Üç örnek kâğıt okundu.';
  busy = false; keyInfo();
}
function clearDemo() {
  sheets.filter((s) => s.sample).forEach((s) => URL.revokeObjectURL(s.img));
  sheets = sheets.filter((s) => !s.sample);
  if (demoKey && $('opt-key').value === demoKey) $('opt-key').value = '';
  demoKey = null;
}

/* ---- olaylar ---- */
['opt-n', 'opt-choices', 'opt-title'].forEach((id) => $(id).addEventListener('input', readCfg));
$('opt-key').addEventListener('input', keyInfo);
$('opt-penalty').addEventListener('change', render);
$('form-pdf').addEventListener('click', async () => {
  const b = $('form-pdf'); b.disabled = true;
  try { downloadBlob(await formPdf(cfg.n, cfg.choices, cfg.title), `cevap-kagidi-${cfg.n}-soru.pdf`); } catch (err) { showError($('error'), friendlyError(err)); }
  b.disabled = false;
});
createDropzone({ el: $('drop'), accept: 'application/pdf,.pdf,image/*', multiple: true, onFiles: readFiles });
$('demo').addEventListener('click', demo);
$('demo-clear').addEventListener('click', () => { clearDemo(); keyInfo(); });
$('csv').addEventListener('click', () => { if (sheets.length) downloadBlob(new Blob(['﻿' + rowsText(';')], { type: 'text/csv' }), 'optik-sonuclar.csv'); });
$('copy').addEventListener('click', async () => {
  const b = $('copy');
  try { await navigator.clipboard.writeText(rowsText('\t')); b.textContent = 'Kopyalandı'; } catch { b.textContent = 'Kopyalanamadı'; }
  setTimeout(() => { b.textContent = 'Tabloyu kopyala'; }, 1600);
});
$('clear').addEventListener('click', () => {
  sheets.forEach((s) => URL.revokeObjectURL(s.img)); sheets = [];
  if (demoKey && $('opt-key').value === demoKey) $('opt-key').value = '';
  demoKey = null; $('status').textContent = ''; showError($('error'), null); keyInfo();
});
readCfg();
