// Optik Okuma — cevap kâğıdı üretir, taranan PDF/resimleri tarayıcıda okur, doğru/yanlış/boş ve net hesaplar.
// Hiçbir veri ağa gitmez; pdf.js aynı origin'deki vendor/ klasöründen yüklenir.
import { createDropzone, setProgress, downloadBlob, showError, friendlyError, getPdfJs, tick } from '../assets/js/ba.js';
import * as O from './logic.js';
import * as E from './erisim.js';
import { makeCanvas, drawForm, formPdf, toBlob, rng, sample } from './form.js';

const $ = (id) => document.getElementById(id);
const cfg = { n: 40, choices: 5, title: '', booklet: false };
let sheets = [], seq = 0, selId = null, demoKey = null, busy = false, keysPending = 0, unsaved = false, autoRead = false;

/* ---- ayarlar ve önizleme ---- */
function readCfg() {
  cfg.n = Math.max(5, Math.min(O.MAXQ, parseInt($('opt-n').value, 10) || 40));
  cfg.choices = Number($('opt-choices').value);
  cfg.title = $('opt-title').value.trim();
  cfg.booklet = $('opt-booklet').checked;
  $('key-b-field').hidden = !cfg.booklet;
  $('key-a-label').textContent = cfg.booklet ? 'A kitapçığı cevapları sırayla (iptal edilen soru için - yazın)' : 'Cevaplar sırayla (iptal edilen soru için - yazın)';
  drawForm($('preview').getContext('2d'), cfg.n, cfg.choices, cfg.title, 3, { booklet: cfg.booklet });
  keyInfo();
}
// "1-A 2-B" ya da "1. A" biçiminde yapıştırılan numaralı anahtarda numaradan sonraki tire "iptal" sayılmaz
const keyStr = (id = 'opt-key') => $(id).value.toUpperCase().replace(/\d+\s*[-–.):=]\s*(?=[A-E-])/g, '').replace(/[^A-E-]/g, '');
/** Kâğıdın puanlanacağı anahtar: kitapçıklı modda kâğıttaki kitapçık türüne göre seçilir. null: anahtar yok ya da tür belirsiz. */
function keyFor(s) {
  if (!cfg.booklet) return keyStr() || null;
  if (s.booklet === 'A') return keyStr() || null;
  if (s.booklet === 'B') return keyStr('opt-key-b') || null;
  return null;
}
const sectionsOf = () => O.parseSections($('opt-sections').value, cfg.n);
function keyLine(k) {
  const cnt = k.replace(/-/g, '').length;
  const n = paperN(), diff = n - k.length;
  return `${k.length} soru girildi${k.length !== cnt ? ` (${k.length - cnt} iptal)` : ''}. Kâğıttaki soru sayısı: ${n}.${diff > 0 ? ` ${diff} cevap eksik.` : diff < 0 ? ` ${-diff} cevap fazla.` : ''}`;
}
/** Okunan kâğıtlar varsa ve hepsi aynıysa kâğıdın kendi soru sayısı, yoksa 1. adımdaki sayı. */
function paperN() {
  const ns = new Set(sheets.filter((s) => s.ok).map((s) => s.n));
  return ns.size === 1 ? [...ns][0] : cfg.n;
}
/** Anahtardaki yazım sorunları: tanınmayan harf sırayı kaydırır, kâğıtta olmayan şık herkese yanlış yazdırır. */
function keyProblems(id, k) {
  const out = [], raw = $(id).value.toUpperCase(), odd = [...new Set(raw.match(/[^A-E\d\s.,;:()=/|–-]/g) || [])];
  if (odd.length) out.push(`Tanınmayan karakter atlandı: ${odd.join(' ')}. Sıra kaymış olabilir.`);
  const ok = sheets.filter((s) => s.ok), choices = ok.length ? Math.max(...ok.map((s) => s.choices)) : cfg.choices;
  const over = [...k].map((c, i) => (O.LET.indexOf(c) >= choices ? i + 1 : 0)).filter(Boolean);
  if (over.length) out.push(`Kâğıt ${choices} şıklı ama anahtarda ${O.LET[choices]} var (soru ${over.slice(0, 8).join(', ')}${over.length > 8 ? '…' : ''}).`);
  return out;
}
function setHint(id, text, warn) { $(id).textContent = text; $(id).classList.toggle('oo-warn', !!warn); }
function keyInfo() {
  const k = keyStr(), kb = keyStr('opt-key-b');
  const pa = keyProblems('opt-key', k), pb = keyProblems('opt-key-b', kb), n = paperN();
  setHint('key-info', [k.length ? keyLine(k) : 'Anahtar girilmeden kâğıtlar okunur ama doğru, yanlış ve net hesaplanmaz.', ...pa].join(' '), pa.length || (k.length && k.length !== n));
  setHint('key-b-info', [kb.length ? keyLine(kb) + (k.length && kb.length !== k.length ? ' A ve B anahtarlarının uzunluğu farklı.' : '')
    : 'B kitapçığı işaretleyen öğrenciler bu anahtarla puanlanır.', ...pb].join(' '), pb.length || (kb.length && kb.length !== n));
  const sec = sectionsOf();
  $('sections-info').classList.toggle('oo-warn', sec.errors.length > 0);
  $('sections-info').textContent = sec.sections.length || sec.errors.length
    ? [sec.sections.length ? sec.sections.map((x) => `${x.name}: ${x.to - x.from + 1} soru`).join(' · ') + (sec.errors.length ? '.' : '') : '', ...sec.errors].filter(Boolean).join(' ')
    : 'Örneğin "Türkçe 1-20" ve alt satıra "Matematik 21-40" yazarsanız tabloda her dersin doğru, yanlış, boş ve neti ayrıca görünür.';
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
  // anahtar bekleniyorken okunamayan sayfa: sıradaki öğrenci kâğıdı anahtar sayılmasın diye okuma durur
  if (!r.ok && keysPending > 0 && !isSample) return 'keyfail';
  const s = { id: ++seq, label, sample: !!isSample, ok: r.ok, error: r.error, w: c.width, h: c.height };
  if (r.ok) {
    Object.assign(s, { n: r.n, choices: r.choices, answers: r.answers, no: r.no, booklet: r.booklet, H: r.H, kalite: r.kalite });
    if (keysPending > 0 && !isSample) {
      // anahtar kâğıdı: kitapçıklı modda kâğıttaki türe göre A ya da B kutusuna yazılır (tür boşsa sırayla A, sonra B)
      const ans = r.answers.map((a) => (a.pick >= 0 ? O.LET[a.pick] : '-')).join('');
      const target = !cfg.booklet ? 'opt-key' : r.booklet === 'B' ? 'opt-key-b' : r.booklet === 'A' ? 'opt-key' : (keysPending === 2 ? 'opt-key' : 'opt-key-b');
      $(target).value = ans;
      const weak = r.answers.map((a, i) => (a.st === 'supheli' || a.st === 'cift' || a.st === 'bos' ? i + 1 : 0)).filter(Boolean);
      if (weak.length) keyWarn.push(`${cfg.booklet ? (target === 'opt-key-b' ? 'B kitapçığı anahtarında' : 'A kitapçığı anahtarında') : 'Anahtar kâğıdında'} şu sorular boş, çift ya da soluk: ${weak.join(', ')}. Anahtar kutusunda "-" olan sorular puanlanmaz; kutudan düzeltin.`);
      if (--keysPending === 0) $('opt-firstkey').checked = false;
      demoKey = null; keyInfo();
      return 'key';
    }
    const cr = O.crop(g, c.width, c.height, r.H, { x: O.NAME.x + 0.6, y: O.NAME.y + 3.6, w: O.NAME.w - 1.2, h: O.NAME.h - 4.2 }, 4);
    const nc = makeCanvas(cr.w, cr.h), id = nc.getContext('2d').createImageData(cr.w, cr.h);
    for (let i = 0; i < cr.g.length; i++) { id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = cr.g[i]; id.data[i * 4 + 3] = 255; }
    nc.getContext('2d').putImageData(id, 0, 0); s.name = nc.toDataURL('image/png');
  }
  if (!isSample) unsaved = true;
  s.img = URL.createObjectURL(await toBlob(c, 'image/jpeg', 0.72));
  sheets.push(s);
  if (s.ok && !isSample) E.countSheets(); // örnekler ve cevap anahtarı deneme hakkından düşmez
  return s;
}
const KEYFAIL = 'cevap anahtarı sayfası okunamadı, okuma durduruldu. Öğrenci kâğıdı anahtar sayılmasın diye sonraki sayfalara geçilmedi. Anahtar kâğıdını yeniden tarayın ya da cevapları kutuya yazıp "ilk sayfa anahtar" seçimini kaldırın.';
let keyWarn = [];
const quotaOver = () => keysPending <= 0 && E.remaining() < 1;
E.mountTrialBox($('trial'), 'kurum/#lisans');
E.licenseReady().catch(() => null);
async function readFiles(files) {
  if (!files.length) return;
  if (busy) { showError($('error'), 'Bir okuma sürüyor. Bitince bu dosyaları yeniden bırakın.'); return; }
  keyWarn = [];
  await E.licenseReady().catch(() => null);
  if (busy) return;
  if (E.remaining() < 1) { showError($('error'), E.limitMessage()); return; }
  busy = true; showError($('error'), null);
  keysPending = $('opt-firstkey').checked ? (cfg.booklet ? 2 : 1) : 0;
  if (sheets.some((s) => s.sample)) clearDemo();
  let done = 0, keyRead = false, stop = false, nth = 0; const bad = [];
  $('status').textContent = '';
  try {
    for (const file of files) {
      if (stop) break;
      nth++;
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
          if (quotaOver()) { bad.push(E.limitMessage()); stop = true; break; }
          const page = await doc.getPage(p), v0 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: 1800 / Math.max(v0.width, v0.height) });
          const c = makeCanvas(Math.round(vp.width), Math.round(vp.height)), ctx = c.getContext('2d', { willReadFrequently: true });
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          const res = await addPage(c, `${file.name} · s.${p}`); page.cleanup();
          if (res === 'keyfail') { bad.push(`${file.name}, sayfa ${p}: ${KEYFAIL}`); stop = true; break; }
          if (res === 'key') keyRead = true;
          done++; render();
        }
        await doc.destroy();
      } else {
        if (quotaOver()) { bad.push(E.limitMessage()); break; }
        let bmp;
        try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { bad.push(`"${file.name}" açılamadı; PDF, JPG ya da PNG yükleyin.`); continue; }
        setProgress($('progress'), (nth - 0.5) / files.length * 100, `${file.name} okunuyor…${files.length > 1 ? ` (${nth} / ${files.length})` : ''}`); await tick();
        const sc = Math.min(1, 2000 / Math.max(bmp.width, bmp.height)), c = makeCanvas(Math.round(bmp.width * sc), Math.round(bmp.height * sc)), ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(bmp, 0, 0, c.width, c.height);
        const res = await addPage(c, file.name);
        if (res === 'keyfail') { bad.push(`${file.name}: ${KEYFAIL}`); stop = true; break; }
        if (res === 'key') keyRead = true;
        done++; render();
      }
    }
    $('status').textContent = `${done} sayfa okundu.${keyRead ? (cfg.booklet ? ' İlk sayfalar cevap anahtarı olarak alındı.' : ' İlk sayfa cevap anahtarı olarak alındı.') : ''}`;
    if (bad.length || keyWarn.length) showError($('error'), [...bad, ...keyWarn].join('\n'));
    else if (done && !autoRead) $('results').scrollIntoView({ block: 'start' });
  } catch (err) {
    console.error(err);
    showError($('error'), friendlyError(err));
  }
  setProgress($('progress'), null);
  keysPending = 0;
  busy = false; keyInfo();
}

/* ---- tablo ---- */
const flagsOf = (s) => (s.ok ? s.answers.filter((a) => a.st === 'supheli' || a.st === 'cift').length + (cfg.booklet && !'AB'.includes(s.booklet || 'x') ? 1 : 0) : 0);
const fmt = (x) => (Math.round(x * 100) / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ansStr = (s) => s.answers.map((a) => (a.pick >= 0 ? O.LET[a.pick] : a.pick === -2 ? '*' : '-')).join('');
const bookletText = (s) => (s.booklet === 'A' || s.booklet === 'B' ? s.booklet : s.booklet === '?' ? 'çift' : 'boş');
/** Kâğıdın puanını ve ders puanlarını günceller. */
function scoreSheet(s, pen, secs) {
  const k = s.ok ? keyFor(s) : null;
  s.sc = k ? O.score(s.answers, k, pen) : null;
  s.secSc = k && secs.length ? O.scoreSections(s.answers, k, pen, secs) : null;
}
function renderHead(secs) {
  const tr = $('thead-row'); tr.textContent = '';
  const th = (t, cls) => { const e = document.createElement('th'); if (cls) e.className = cls; e.textContent = t; tr.appendChild(e); };
  th('#', 'n'); th('Kaynak'); th('Ad soyad (kâğıttan)'); th('Öğrenci no', 'n');
  th('Doğru', 'n'); th('Yanlış', 'n'); th('Boş', 'n'); th('Net', 'n'); th('Puan', 'n');
  if (cfg.booklet) th('Kitapçık');
  for (const x of secs) th(`${x.name} net`, 'n');
  th('Durum');
}
/** Kontrol gereken kâğıt: okunamayan, işareti ya da numarası net olmayan, taraması zayıf olan. */
const needsLook = (s) => !s.ok || flagsOf(s) > 0 || /\?/.test(s.no) || !!O.qualityNote(s.kalite);
/** Kâğıtlar seçilen sırada; okunamayan ve değeri olmayanlar sona kalır. */
function sorted() {
  const by = $('view-sort').value, list = [...sheets];
  if (by === 'no') list.sort((a, b) => (a.no ? 0 : 1) - (b.no ? 0 : 1) || String(a.no || '').localeCompare(String(b.no || ''), 'tr', { numeric: true }));
  if (by === 'net') list.sort((a, b) => (b.sc ? b.sc.net : -Infinity) - (a.sc ? a.sc.net : -Infinity) || 0);
  return list;
}
const shown = () => sorted().filter((s) => !$('view-flag').checked || needsLook(s) || s.id === selId);
let lastRender = 0;
function render() {
  // yüzlerce kâğıt okunurken tablo her sayfada değil, saniyede birkaç kez çizilir; okuma bitince son hâli çizilir
  if (busy && performance.now() - lastRender < 400) return;
  lastRender = performance.now();
  const pen = Number($('opt-penalty').value), tb = $('rows'), secs = sectionsOf().sections; tb.textContent = '';
  renderHead(secs);
  const nets = []; let fl = 0;
  for (const s of sheets) { scoreSheet(s, pen, secs); if (s.sc) nets.push(s.sc.net); if (needsLook(s)) fl++; }
  const okN = sheets.filter((s) => s.ok).length;
  shown().forEach((s) => {
    const i = sheets.indexOf(s);
    const tr = document.createElement('tr'); if (s.id === selId) tr.className = 'is-sel';
    tr.tabIndex = 0;
    const td = (t, cls) => { const e = document.createElement('td'); if (cls) e.className = cls; if (t !== undefined) e.textContent = t; tr.appendChild(e); return e; };
    td(i + 1, 'n');
    { const c = td(), f = document.createElement('span'), at = s.label.lastIndexOf(' · '); f.className = 'oo-src'; f.textContent = at > 0 ? s.label.slice(0, at) : s.label; c.title = s.label; c.append(f, at > 0 ? s.label.slice(at) : ''); }
    const nm = td(); if (s.name) { const im = document.createElement('img'); im.src = s.name; im.alt = 'Kâğıttaki ad soyad'; nm.appendChild(im); }
    td(s.ok ? (s.no || '–') : '–', 'n');
    if (s.sc) { td(s.sc.D, 'n'); td(s.sc.Y, 'n'); td(s.sc.B, 'n'); td(fmt(s.sc.net), 'n'); td(fmt(s.sc.puan), 'n'); }
    else { for (let j = 0; j < 5; j++) td('–', 'n'); }
    if (cfg.booklet) td(s.ok ? bookletText(s) : '–');
    secs.forEach((x, j) => {
      const c = td(undefined, 'n');
      if (!s.secSc) { c.textContent = '–'; return; }
      const r = s.secSc[j], b = document.createElement('b'), sub = document.createElement('span');
      b.textContent = fmt(r.net); sub.className = 'oo-sub'; sub.textContent = `${r.D}D ${r.Y}Y ${r.B}B`;
      c.title = `${x.name}: ${r.D} doğru, ${r.Y} yanlış, ${r.B} boş`;
      c.append(b, sub);
    });
    const st = td(), pl = document.createElement('span'), f = flagsOf(s);
    if (!s.ok) { pl.className = 'oo-pill is-bad'; pl.textContent = 'Okunamadı'; } else if (f) { pl.className = 'oo-pill is-warn'; pl.textContent = `${f} soru kontrol`; } else if (/\?/.test(s.no)) { pl.className = 'oo-pill is-warn'; pl.textContent = 'Numara kontrol'; } else if (O.qualityNote(s.kalite)) { pl.className = 'oo-pill is-warn'; pl.textContent = 'Tarama zayıf'; } else { pl.className = 'oo-pill is-ok'; pl.textContent = 'Temiz'; }
    if (s.ok && O.qualityNote(s.kalite)) pl.title = 'Tarama kalitesi: ' + O.qualityNote(s.kalite) + '.';
    if (s.ok && cfg.booklet && !'AB'.includes(s.booklet || 'x')) pl.textContent = f > 1 ? `Kitapçık + ${f - 1} soru kontrol` : 'Kitapçık türü seçin';
    // kitapçığının anahtarı girilmemiş kâğıt puansızdır, "Temiz" görünmesin
    if (cfg.booklet && s.ok && !s.sc && pl.textContent === 'Temiz') { pl.className = 'oo-pill is-warn'; pl.textContent = 'Anahtar yok'; }
    st.appendChild(pl);
    if (s.sc) st.dataset.net = `Net ${fmt(s.sc.net)}`; // telefonda net sütunu ekrana sığmaz, durumun altında gösterilir
    const open = () => openSheet(s);
    tr.addEventListener('click', open);
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    tb.appendChild(tr);
  });
  $('t-count').textContent = okN; $('t-flag').textContent = fl;
  $('t-avg').textContent = nets.length ? fmt(nets.reduce((a, b) => a + b, 0) / nets.length) : '–';
  $('t-max').textContent = nets.length ? fmt(Math.max(...nets)) : '–';
  $('results').hidden = sheets.length === 0;
  $('demo-note').hidden = !sheets.some((s) => s.sample);
  if (!sheets.some((s) => s.id === selId)) { $('detail').hidden = true; selId = null; }
  const bad = sheets.filter((s) => !s.ok).length;
  $('drop-bad').hidden = !bad; $('drop-bad').textContent = `Okunamayanları çıkar (${bad})`;
  const miss = missingKeys();
  $('key-miss').hidden = !miss.length;
  $('key-miss-text').textContent = !cfg.booklet ? 'Cevap anahtarı girilmedi. Doğru, yanlış ve net için 2. adıma anahtarı yazın; kâğıtları yeniden okutmanız gerekmez.'
    : `${miss.join(' ve ')} kitapçığının anahtarı girilmedi; bu kitapçığı işaretleyen kâğıtların neti hesaplanmaz.`;
  queueUi(); layoutInfo();
}
/** Okunan kâğıtların ihtiyaç duyduğu ama boş duran anahtarlar. */
function missingKeys() {
  const ok = sheets.filter((s) => s.ok);
  if (!cfg.booklet) return ok.length && !keyStr() ? ['A'] : [];
  return ['A', 'B'].filter((b) => ok.some((s) => s.booklet === b) && !keyStr(b === 'A' ? 'opt-key' : 'opt-key-b'));
}
$('key-go').addEventListener('click', () => { const t = $(missingKeys()[0] === 'B' ? 'opt-key-b' : 'opt-key'); t.focus(); t.scrollIntoView({ block: 'center' }); });

/* ---- kâğıt ayrıntısı: işaretlerin kâğıt üzerinde gösterimi ve elle düzeltme ---- */
function openSheet(s) {
  selId = s.id; render(); showDetail(s);
  $('detail').scrollIntoView({ block: 'start' }); $('detail-title').focus({ preventScroll: true });
}
/** Anahtar varsa her sorunun verilen cevabını ve yanlışsa doğrusunu gösterir. */
function drawMarks(s) {
  const ol = $('detail-marks'), k = s.ok ? keyFor(s) : null; ol.textContent = ''; ol.hidden = !k;
  $('marks-info').textContent = k ? 'Soru soru cevaplar; yanlışlarda okun sağındaki harf doğru cevaptır.' : s.ok ? 'Okunan cevaplar' : '';
  if (!k) return;
  s.answers.forEach((a, q) => {
    const key = k[q], given = a.pick >= 0 ? O.LET[a.pick] : a.pick === -2 ? '*' : '', li = document.createElement('li'), no = document.createElement('span'), b = document.createElement('b');
    const kind = !key || key === '-' ? 'iptal' : !given ? 'bos' : given === key ? 'd' : 'y';
    li.className = `is-${kind}`; no.textContent = q + 1;
    b.textContent = kind === 'y' ? `${given}→${key}` : given || '–';
    li.title = `${q + 1}. soru: ${kind === 'd' ? 'doğru' : kind === 'y' ? `yanlış, doğrusu ${key}${given === '*' ? ' (çift işaret)' : ''}` : kind === 'bos' ? `boş, doğrusu ${key}` : 'puanlanmaz'}`;
    li.append(no, b); ol.appendChild(li);
  });
}
const stepSheet = (d) => { const l = shown(), t = l[l.findIndex((s) => s.id === selId) + d]; if (t) openSheet(t); };
$('detail-prev').addEventListener('click', () => stepSheet(-1));
$('detail-next').addEventListener('click', () => stepSheet(1));
$('detail-close').addEventListener('click', () => {
  const i = shown().findIndex((s) => s.id === selId); selId = null; render();
  const rows = $('rows').children, row = rows[Math.min(i, rows.length - 1)]; if (row) row.focus();
});
/** Kâğıtları listeden çıkarır (boş arka yüz, yanlış ya da iki kez taranmış sayfa). */
function removeSheets(list) {
  list.forEach((s) => URL.revokeObjectURL(s.img));
  sheets = sheets.filter((s) => !list.includes(s));
  rvHist = rvHist.filter((h) => !list.includes(h.s));
  keyInfo();
  if (!$('review-panel').hidden) showReview();
}
$('drop-bad').addEventListener('click', () => { if (!busy) { removeSheets(sheets.filter((s) => !s.ok)); $('results-title').focus({ preventScroll: true }); } });
let removeAsk = 0;
$('detail-remove').addEventListener('click', () => {
  const s = sheets.find((x) => x.id === selId); if (!s || busy) return;
  // okunmuş kâğıt ikinci basışla çıkar; okunamayan sayfada kaybedilecek sonuç yoktur
  if (s.ok && removeAsk !== s.id) { removeAsk = s.id; $('detail-remove').textContent = 'Sonucu da silinsin mi? Evet'; return; }
  const l = shown(), i = l.indexOf(s), next = l[i + 1] || l[i - 1];
  removeSheets([s]);
  if (next) openSheet(next); else $('results-title').focus({ preventScroll: true });
});
/** Elle düzeltmeden sonra tablo ve ayrıntı yeniden çizilir; klavye odağı aynı kutuda kalır. */
function afterEdit(s, id) { if (!s.sample) unsaved = true; render(); showDetail(s); if (!$('review-panel').hidden) showReview(); const e = $(id); if (e) e.focus({ preventScroll: true }); }
function showDetail(s) {
  removeAsk = 0; $('detail-remove').textContent = 'Bu kâğıdı listeden çıkar';
  { const l = shown(), i = l.indexOf(s); $('detail-prev').disabled = i <= 0; $('detail-next').disabled = i >= l.length - 1; }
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
        const b = O.placed(s, q, k), p = O.project(s.H, b[0], b[1]), p2 = O.project(s.H, b[0] + O.geom(s.n).r + 0.5, b[1]), r = Math.hypot(p2[0] - p[0], p2[1] - p[1]) * sc;
        x.strokeStyle = col; x.beginPath(); x.arc(p[0] * sc, p[1] * sc, r, 0, Math.PI * 2); x.stroke();
      }
    });
  };
  im.src = s.img;
  const fl = $('flags'); fl.textContent = '';
  const db = $('detail-booklet'), ds = $('detail-sections'); db.textContent = ''; ds.textContent = '';
  drawMarks(s);
  if (!s.ok) { $('detail-info').textContent = `${s.error} Boş arka yüz ya da başka bir form ise listeden çıkarın; sınav kâğıdıysa düzgün yerleştirip yeniden tarayın.`; $('detail-answers').textContent = ''; return; }
  {
    // öğrenci numarası: okunan değer gösterilir, elle düzeltilebilir (kâğıttaki "?" okunamayan hanedir)
    const d = document.createElement('div'), t = document.createElement('label'), i = document.createElement('input');
    d.className = 'oo-flag'; t.htmlFor = i.id = `no-${s.id}`; i.type = 'text'; i.inputMode = 'numeric'; i.maxLength = 6; i.value = s.no || '';
    t.textContent = `Öğrenci numarası · ${s.noSet ? 'elle yazıldı' : /\?/.test(s.no) ? 'eksik okundu, düzeltin' : s.no ? 'kâğıttan okundu' : 'kâğıtta boş'}`;
    i.addEventListener('change', () => { s.no = i.value.replace(/\D/g, ''); s.noSet = true; afterEdit(s, i.id); });
    d.append(t, i); db.appendChild(d);
  }
  if (cfg.booklet) {
    // kitapçık türü: kâğıttan okunan değer gösterilir, elle değiştirilebilir
    const d = document.createElement('div'); d.className = 'oo-flag';
    const t = document.createElement('label'); t.htmlFor = `bk-${s.id}`;
    t.textContent = `Kitapçık türü · ${s.bookletSet ? 'elle seçildi' : `kâğıtta ${bookletText(s)}`}`;
    const sel = document.createElement('select'); sel.id = t.htmlFor;
    for (const [v, l] of [['', 'Seçilmedi'], ['A', 'A kitapçığı'], ['B', 'B kitapçığı']]) {
      const op = document.createElement('option'); op.value = v; op.textContent = l; if (v === (s.booklet === '?' ? '' : s.booklet)) op.selected = true; sel.appendChild(op);
    }
    sel.addEventListener('change', () => { s.booklet = sel.value; s.bookletSet = true; afterEdit(s, sel.id); });
    d.append(t, sel); db.appendChild(d);
  }
  const secs = sectionsOf().sections;
  if (s.secSc && secs.length) {
    const tbl = document.createElement('table'); tbl.className = 'oo-sections';
    const head = tbl.createTHead().insertRow();
    for (const h of ['Ders', 'Sorular', 'Doğru', 'Yanlış', 'Boş', 'Net']) { const th = document.createElement('th'); th.textContent = h; head.appendChild(th); }
    const body = tbl.createTBody();
    secs.forEach((x, j) => {
      const r = s.secSc[j], row = body.insertRow();
      for (const v of [x.name, `${x.from}–${x.to}`, r.D, r.Y, r.B, fmt(r.net)]) row.insertCell().textContent = v;
    });
    ds.appendChild(tbl);
  }
  const list = []; s.answers.forEach((a, q) => { if (a.st === 'supheli' || a.st === 'cift' || a.st === 'elle') list.push(q); });
  $('detail-info').textContent = list.length ? 'Aşağıdaki sorularda işaret net değil. Kâğıda bakıp doğru cevabı seçin; puan hemen güncellenir.' : 'Bu kâğıtta kontrol gerektiren soru yok.';
  for (const q of list) {
    const a = s.answers[q], d = document.createElement('div'); d.className = 'oo-flag';
    const t = document.createElement('label'); t.htmlFor = `fx-${s.id}-${q}`;
    t.textContent = `${q + 1}. soru · ${a.st === 'cift' ? 'çift işaret' : a.st === 'elle' ? 'elle düzeltildi' : O.why(a)}`;
    const sel = document.createElement('select'); sel.id = t.htmlFor;
    for (const [v, l] of [['-2', 'Geçersiz (yanlış say)'], ['-1', 'Boş'], ...O.LET.slice(0, s.choices).split('').map((ch, i) => [String(i), ch])]) {
      const op = document.createElement('option'); op.value = v; op.textContent = l; if (Number(v) === a.pick) op.selected = true; sel.appendChild(op);
    }
    sel.addEventListener('change', () => { a.pick = Number(sel.value); a.st = 'elle'; afterEdit(s, sel.id); });
    d.append(t, sel); fl.appendChild(d);
  }
  // anahtar varken aynı cevaplar soru soru listede; düz satır yalnızca anahtarsız okumada gösterilir
  $('detail-answers').textContent = $('detail-marks').hidden === false ? '' : ansStr(s).replace(/(.{5})/g, '$1 ');
}

/* ---- dışa aktarım ---- */
function rowsText(sep) {
  const q = (t) => { t = String(t); return /[;",\t\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const secs = sectionsOf().sections;
  const head = ['Sıra', 'Kaynak', 'Öğrenci No'];
  if (cfg.booklet) head.push('Kitapçık');
  head.push('Doğru', 'Yanlış', 'Boş', 'Net', 'Puan');
  for (const x of secs) head.push(`${x.name} Doğru`, `${x.name} Yanlış`, `${x.name} Boş`, `${x.name} Net`);
  head.push('Kontrol gereken soru', 'Cevaplar');
  const out = [head.map(q).join(sep)];
  sorted().forEach((s) => {
    const sc = s.sc, row = [sheets.indexOf(s) + 1, q(s.label), s.ok ? s.no : ''];
    if (cfg.booklet) row.push(s.ok ? bookletText(s) : '');
    row.push(sc ? sc.D : '', sc ? sc.Y : '', sc ? sc.B : '', sc ? fmt(sc.net) : '', sc ? fmt(sc.puan) : '');
    secs.forEach((x, j) => { const r = s.secSc && s.secSc[j]; row.push(r ? r.D : '', r ? r.Y : '', r ? r.B : '', r ? fmt(r.net) : ''); });
    row.push(s.ok ? flagsOf(s) : 'okunamadı', s.ok ? ansStr(s) : '');
    out.push(row.join(sep));
  });
  return out.join('\r\n');
}

/* ---- kontrol kuyruğu: şüpheli işaretler tek tek, klavyeyle karara bağlanır ---- */
let rvHist = [], rvCache = null;
// rvSeen: satırı ekrana çizilmiş, karara açık soru. Kullanıcının görmediği soru karara bağlanmaz.
// rvTurn: son çizim isteği (geciken eski çizim yenisinin üstüne yazmasın); rvClick: son tıklama (çift tıklama sonraki soruya geçmesin)
let rvSeen = null, rvTurn = 0, rvClick = -Infinity;
const DOUBLE_MS = 500;
function queueUi() {
  const n = O.reviewQueue(sheets).length, bad = sheets.filter((s) => !s.ok).length;
  $('review').hidden = n === 0 && $('review-panel').hidden;
  $('review').textContent = n ? `Şüphelileri kontrol et (${n})` : 'Kuyruk boş';
  const w = [];
  if (n) w.push(`Kontrol kuyruğunda ${n} soru var; dışa aktarılan dosyalarda bu sorular okunduğu gibi yer alır.`);
  const ok = sheets.filter((s) => s.ok), seen = new Map(), half = ok.filter((s) => /\?/.test(s.no)).length, none = ok.filter((s) => !s.no).length;
  for (const s of ok) if (s.no && !/\?/.test(s.no)) seen.set(s.no, (seen.get(s.no) || 0) + 1);
  const twice = [...seen].filter(([, c]) => c > 1).map(([no]) => no);
  const noBook = cfg.booklet ? ok.filter((s) => !'AB'.includes(s.booklet || 'x')).length : 0;
  if (noBook) w.push(`${noBook} kâğıtta kitapçık türü belli değil; satıra tıklayıp seçin, seçilene kadar puanlanmaz.`);
  if (half) w.push(`${half} kâğıtta öğrenci numarası eksik okundu; satıra tıklayıp düzeltin.`);
  if (none) w.push(`${none} kâğıtta öğrenci numarası boş.`);
  if (twice.length) w.push(`Aynı numara birden çok kâğıtta: ${twice.slice(0, 6).join(', ')}${twice.length > 6 ? '…' : ''}.`);
  const off = ok.filter((s) => { const k = keyFor(s); return k && k.length !== s.n; }).length;
  if (off) w.push(`${off} kâğıdın soru sayısı cevap anahtarının uzunluğuyla aynı değil; netler eksik ya da yanlış olabilir.`);
  if (bad) w.push(`${bad} sayfa okunamadı; bu sayfalar TXT ve DAT dosyasına yazılmaz.`);
  $('queue-warn').hidden = !w.length; $('queue-warn').textContent = w.join(' ');
}
/** Kâğıdın taramasını bir kez çözüp piksellerini saklar (yalnızca o anki kâğıt için). */
async function pixelsOf(s) {
  if (rvCache && rvCache.id === s.id) return rvCache;
  const im = new Image(); im.src = s.img; await im.decode();
  const c = makeCanvas(s.w, s.h), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, s.w, s.h);
  rvCache = { id: s.id, d: x.getImageData(0, 0, s.w, s.h).data };
  return rvCache;
}
/** Sorunun satırını düzeltilmiş (döndürülmüş) olarak çizer ve şüpheli yuvarlakları halkayla gösterir. */
async function drawRow(s, q, turn) {
  const px = await pixelsOf(s); if (turn !== rvTurn) return;
  const c = $('rv-canvas'), b0 = O.placed(s, q, 0), bl = O.placed(s, q, s.choices - 1);
  const box = { x: b0[0] - 10, y: b0[1] - 4, w: bl[0] - b0[0] + 15, h: 8 }, ppm = 640 / box.w;
  c.width = 640; c.height = Math.round(box.h * ppm);
  const x = c.getContext('2d'), id = x.createImageData(c.width, c.height);
  for (let yy = 0; yy < c.height; yy++) for (let xx = 0; xx < c.width; xx++) {
    const p = O.project(s.H, box.x + (xx + 0.5) / ppm, box.y + (yy + 0.5) / ppm), ix = Math.round(p[0]), iy = Math.round(p[1]), o = (yy * c.width + xx) * 4;
    if (ix < 0 || iy < 0 || ix >= s.w || iy >= s.h) { id.data[o] = id.data[o + 1] = id.data[o + 2] = 255; }
    else { const k = (iy * s.w + ix) * 4; id.data[o] = px.d[k]; id.data[o + 1] = px.d[k + 1]; id.data[o + 2] = px.d[k + 2]; }
    id.data[o + 3] = 255;
  }
  x.putImageData(id, 0, 0);
  const a = s.answers[q]; x.lineWidth = 3;
  for (let k = 0; k < s.choices; k++) {
    if (a.sc[k] < O.MAYBE) continue;
    const b = O.placed(s, q, k); x.strokeStyle = a.sc[k] >= O.FILL ? (a.st === 'cift' ? '#d93025' : '#1f9d55') : '#e08a00';
    x.beginPath(); x.arc((b[0] - box.x) * ppm, (b[1] - box.y) * ppm, (O.geom(s.n).r + 0.7) * ppm, 0, Math.PI * 2); x.stroke();
  }
}
function rvCurrent() {
  const it = O.reviewQueue(sheets)[0]; if (!it) return null;
  return { s: sheets.find((x) => x.id === it.id), q: it.q };
}
async function showReview() {
  const p = $('review-panel'), cur = rvCurrent(), bt = $('rv-buttons'), turn = ++rvTurn; bt.textContent = ''; rvSeen = null;
  const btn = (label, fn, cls) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'ba-btn' + (cls ? ' ' + cls : ''); b.textContent = label; b.addEventListener('click', fn); bt.appendChild(b); return b; };
  // klavyeyle basışta detail 0'dır; süre yalnızca fare ve dokunma için
  const once = (fn) => (e) => { if (e.detail) { if (e.timeStamp - rvClick < DOUBLE_MS) return; rvClick = e.timeStamp; } fn(); };
  p.setAttribute('aria-busy', String(!!cur));
  if (!cur) {
    $('rv-info').textContent = rvHist.length ? `Kuyruk boş. ${rvHist.length} soru karara bağlandı.` : 'Kontrol gerektiren soru yok.';
    $('rv-canvas').hidden = true;
    if (rvHist.length) btn('Geri al', once(undoReview));
    btn('Kapat', closeReview);
    return;
  }
  const { s, q } = cur, a = s.answers[q], left = O.reviewQueue(sheets).length, i = sheets.indexOf(s) + 1;
  $('rv-info').textContent = `${left} soru kaldı · ${i}. kâğıt (${s.label}${s.no ? ', no ' + s.no : ''}) · ${q + 1}. soru · ${a.st === 'cift' ? 'çift işaret' : O.why(a)}${a.pick >= 0 ? ` · okunan: ${O.LET[a.pick]}` : ''}`;
  $('rv-canvas').hidden = false;
  for (let k = 0; k < s.choices; k++) btn(O.LET[k], once(() => decide(k)), a.pick === k ? 'ba-btn-primary' : '');
  btn('Boş', once(() => decide(-1))); btn('Geçersiz', once(() => decide(-2)));
  btn('Okunduğu gibi bırak', once(() => decide(a.pick)));
  if (rvHist.length) btn('Geri al', once(undoReview));
  btn('Kapat', closeReview);
  p.hidden = false;
  await drawRow(s, q, turn);
  if (turn !== rvTurn) return;
  rvSeen = { s, q }; p.setAttribute('aria-busy', 'false');
}
function decide(pick) {
  const cur = rvCurrent(); if (!cur || !rvSeen || rvSeen.s !== cur.s || rvSeen.q !== cur.q) return;
  const a = cur.s.answers[cur.q];
  rvHist.push({ s: cur.s, q: cur.q, pick: a.pick, st: a.st });
  a.pick = pick; a.st = 'elle'; if (!cur.s.sample) unsaved = true;
  afterReview(cur.s);
}
function undoReview() {
  const h = rvHist.pop(); if (!h) return;
  Object.assign(h.s.answers[h.q], { pick: h.pick, st: h.st });
  afterReview(h.s);
}
function afterReview(s) {
  render(); if (selId === s.id) showDetail(s);
  showReview(); $('review-panel').focus();
}
function openReview() { rvHist = []; $('review-panel').hidden = false; showReview(); $('review-panel').focus(); }
function closeReview() { $('review-panel').hidden = true; rvCache = null; queueUi(); $('review').focus(); }
$('review').addEventListener('click', (e) => { if (e.detail) rvClick = e.timeStamp; openReview(); });
$('review-panel').addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === 'SELECT') return;
  const cur = rvCurrent(), k = e.key.toUpperCase(), li = O.LET.indexOf(k);
  // basılı tutulan tuş tek basış sayılır; Tab ile gezinme etkilenmez
  if (e.repeat && e.key !== 'Tab') { e.preventDefault(); return; }
  if (e.key === 'Escape') closeReview();
  else if (e.key === 'ArrowLeft' || e.key === 'Backspace') undoReview();
  else if (!cur) return;
  else if (k.length === 1 && li >= 0 && li < cur.s.choices) decide(li);
  else if (e.key === '0' || (e.key === ' ' && e.target === $('review-panel'))) decide(-1);
  else if (k === 'X') decide(-2);
  else if (e.key === 'Enter' && e.target === $('review-panel')) decide(cur.s.answers[cur.q].pick);
  else return;
  e.preventDefault();
});

/* ---- sabit sütunlu TXT / DAT ---- */
function layoutInfo() {
  const L = O.parseLayout($('opt-layout').value), first = sheets.find((s) => s.ok);
  const rec = first || { no: '1042', booklet: 'A', answers: Array.from({ length: cfg.n }, (_, i) => ({ pick: i % cfg.choices })) };
  const line = O.fixedLine(L.fields, rec, 1);
  $('layout-info').textContent = L.errors.length ? L.errors.join(' ') : `Satır uzunluğu ${line.length} karakter${first ? '' : ' (örnek kâğıda göre)'}.`;
  $('layout-preview').textContent = line.replace(/ /g, '·') || ' ';
}
function fixedText() {
  const L = O.parseLayout($('opt-layout').value);
  return sheets.filter((s) => s.ok).map((s, i) => O.fixedLine(L.fields, s, i + 1)).join('\r\n') + '\r\n';
}
for (const ext of ['txt', 'dat']) $('fixed-' + ext).addEventListener('click', () => {
  if (sheets.some((s) => s.ok)) { downloadBlob(new Blob([fixedText()], { type: 'text/plain' }), `optik-sonuclar.${ext}`); unsaved = false; }
});
$('opt-layout').addEventListener('input', layoutInfo);

/* ---- tarama klasörünü izleme (Chrome ve Edge): tarayıcının kaydettiği her yeni dosya kendiliğinden okunur ---- */
let watchDir = null, watchTimer = null, polling = false, watchSeen = new Set(), watchSize = new Map(), watchCount = 0;
const WATCH_RE = /\.(pdf|jpe?g|png)$/i;
async function scanDir(markOnly) {
  const fresh = [];
  for await (const [name, h] of watchDir.entries()) {
    if (h.kind !== 'file' || !WATCH_RE.test(name)) continue;
    const f = await h.getFile(), key = `${name}|${f.size}|${f.lastModified}`;
    if (watchSeen.has(key)) continue;
    if (markOnly) { watchSeen.add(key); continue; }
    // dosya hâlâ yazılıyor olabilir: boyutu iki turda aynı kalınca okunur
    if (watchSize.get(name) !== f.size) { watchSize.set(name, f.size); continue; }
    fresh.push({ f, name, key });
  }
  // bu sırada başka bir okuma başladıysa dosyalar okundu sayılmaz, sonraki turda alınır
  if (busy) return [];
  for (const x of fresh) { watchSize.delete(x.name); watchSeen.add(x.key); }
  return fresh.map((x) => x.f).sort((a, b) => a.lastModified - b.lastModified || a.name.localeCompare(b.name, 'tr'));
}
async function pollWatch() {
  if (!watchDir || busy || polling) return;
  polling = true;
  try {
    const fresh = await scanDir(false);
    if (fresh.length) { watchCount += fresh.length; autoRead = true; try { await readFiles(fresh); } finally { autoRead = false; } if (watchDir) watchMsg(); }
  } catch (err) { console.error(err); stopWatch('Klasöre erişim kesildi; izlemeyi yeniden başlatın.'); }
  polling = false;
}
function watchMsg(extra) {
  $('watch-status').textContent = `"${watchDir.name}" izleniyor · ${watchCount} yeni dosya okundu.${extra ? ' ' + extra : ''}`;
}
function stopWatch(msg) {
  clearInterval(watchTimer); watchTimer = null; watchDir = null;
  $('watch').textContent = 'Tarama klasörünü izle';
  $('watch-status').textContent = msg || 'İzleme durduruldu.';
}
if ('showDirectoryPicker' in window) {
  $('watch-box').hidden = false;
  $('watch').addEventListener('click', async () => {
    if (watchDir) { stopWatch(); return; }
    try { watchDir = await window.showDirectoryPicker({ id: 'optik-tarama', mode: 'read' }); } catch { return; }
    watchSeen = new Set(); watchSize = new Map(); watchCount = 0;
    await scanDir(true);
    $('watch').textContent = 'İzlemeyi durdur';
    watchMsg(watchSeen.size ? `Klasörde zaten bulunan ${watchSeen.size} dosya atlandı; onları okumak için yükleme alanına bırakın.` : '');
    watchTimer = setInterval(pollWatch, 1500);
  });
}

/* ---- örnek kâğıtlar ---- */
async function demo() {
  if (busy) return; busy = true; $('demo').disabled = true;
  $('status').textContent = 'Örnek kâğıtlar hazırlanıyor…';
  await tick();
  clearDemo();
  const R = rng(7); let key = ''; for (let i = 0; i < cfg.n; i++) key += O.LET[Math.floor(R() * cfg.choices)];
  if (!keyStr()) { demoKey = key; $('opt-key').value = key; } else key = keyStr().padEnd(cfg.n, 'A').replace(/-/g, 'A');
  const defs = [{ name: 'Elif Kaya', no: '1042', rot: 0.8, dx: 6, dy: -4, dbl: 17, seed: 11 }, { name: 'Mert Yıldız', no: '1057', rot: -1.1, dx: -5, dy: 8, faint: 9, erase: true, seed: 23 }, { name: 'Zeynep Arslan', no: '1063', rot: 180.6, dx: 3, dy: 5, seed: 35 }];
  if (cfg.booklet) defs.forEach((d) => { d.booklet = 'A'; });
  for (let j = 0; j < defs.length; j++) await addPage(sample(cfg.n, cfg.choices, key, defs[j].seed, defs[j]).canvas, `Örnek kâğıt ${j + 1}`, true);
  $('status').textContent = 'Üç örnek kâğıt okundu.';
  busy = false; $('demo').disabled = false; keyInfo();
  $('results').scrollIntoView({ block: 'start' }); $('results-title').focus({ preventScroll: true });
}
function clearDemo() {
  sheets.filter((s) => s.sample).forEach((s) => URL.revokeObjectURL(s.img));
  sheets = sheets.filter((s) => !s.sample);
  if (demoKey && $('opt-key').value === demoKey) $('opt-key').value = '';
  demoKey = null;
}

/* ---- olaylar ---- */
['opt-n', 'opt-choices', 'opt-title'].forEach((id) => $(id).addEventListener('input', readCfg));
$('opt-booklet').addEventListener('change', readCfg);
['opt-key', 'opt-key-b', 'opt-sections'].forEach((id) => $(id).addEventListener('input', keyInfo));
$('opt-penalty').addEventListener('change', () => { render(); const s = sheets.find((x) => x.id === selId); if (s) showDetail(s); });
$('view-sort').addEventListener('change', render);
$('view-flag').addEventListener('change', () => { selId = null; render(); });
$('form-pdf').addEventListener('click', async () => {
  const b = $('form-pdf'); b.disabled = true;
  try { downloadBlob(await formPdf(cfg.n, cfg.choices, cfg.title, { booklet: cfg.booklet }), `cevap-kagidi-${cfg.n}-soru.pdf`); } catch (err) { showError($('error'), friendlyError(err)); }
  b.disabled = false;
});
createDropzone({ el: $('drop'), accept: 'application/pdf,.pdf,image/*', multiple: true, onFiles: readFiles });
$('demo').addEventListener('click', demo);
$('demo-clear').addEventListener('click', () => { clearDemo(); $('status').textContent = ''; keyInfo(); });
// sınır dışı soru sayısı kutuda da düzeltilir: kâğıt kutuda yazandan farklı basılmasın
$('opt-n').addEventListener('change', () => { $('opt-n').value = cfg.n; });
$('csv').addEventListener('click', () => { if (sheets.length) downloadBlob(new Blob(['﻿' + rowsText(';')], { type: 'text/csv' }), 'optik-sonuclar.csv'); unsaved = false; });
$('copy').addEventListener('click', async () => {
  const b = $('copy');
  try { await navigator.clipboard.writeText(rowsText('\t')); b.textContent = 'Kopyalandı'; unsaved = false; } catch { b.textContent = 'Kopyalanamadı'; }
  setTimeout(() => { b.textContent = 'Tabloyu kopyala'; }, 1600);
});
let clearTimer = null;
function clearReset() { clearTimeout(clearTimer); clearTimer = null; $('clear').textContent = 'Temizle'; }
$('clear').addEventListener('click', () => {
  if (busy) return;
  // okunmuş gerçek kâğıtlar tek yanlış basışla silinmesin
  if (!clearTimer && sheets.some((s) => !s.sample)) { $('clear').textContent = 'Hepsi silinsin mi? Evet'; clearTimer = setTimeout(clearReset, 5000); return; }
  clearReset(); unsaved = false;
  sheets.forEach((s) => URL.revokeObjectURL(s.img)); sheets = [];
  if (demoKey && $('opt-key').value === demoKey) $('opt-key').value = '';
  demoKey = null; $('status').textContent = ''; showError($('error'), null); keyInfo();
});
// sonuçlar yalnızca bu sayfada durur: indirilmeden kapatılırsa tarayıcı sorar
window.addEventListener('beforeunload', (e) => { if (unsaved && sheets.length) e.preventDefault(); });
readCfg();
