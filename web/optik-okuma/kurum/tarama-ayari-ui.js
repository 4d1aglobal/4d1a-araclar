// Okuma sekmesi → Tarayıcı ayarını dene: büyük desteden önce bir iki kâğıtla tarama ayarına bakar.
// Kâğıtlar bu bilgisayarda okunur; hiçbiri kaydedilmez, sonuçlara karışmaz.
import { showError, friendlyError, getPdfJs } from '../../assets/js/ba.js';
import * as DB from './db.js';
import { makeCanvas } from '../form.js';
import { eachPage, grayOf, readCanvas, readTemplateCanvas } from '../okuyucu.js';
import { toneStats, skewOf, dpiOf, markStats, judge } from './tarama-ayari.js';

const MAX = 4; // en çok bakılan sayfa
const SB_ARA = 0.004; // ara ton payı bunun altındaysa tarama siyah beyaz
const $ = (id) => document.getElementById(id);
const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };

/** Görüntünün kendi pikselleri üzerinden ton özeti; büyük görüntüde yeniden örneklemeden orta bölge alınır. */
function toneOfImage(img, w, h) {
  const cw = Math.min(w, 1600), ch = Math.min(h, 1600), c = makeCanvas(cw, ch);
  c.getContext('2d', { willReadFrequently: true }).drawImage(img, (cw - w) >> 1, (ch - h) >> 1);
  return toneStats(grayOf(c));
}

/** PDF sayfasındaki taranmış görüntü: { w, h, dpi, tek (1 bit), ton, kompakt } ya da null (görüntü yok). */
async function pdfImage(page, pdfjs) {
  const ops = await page.getOperatorList(), O = pdfjs.OPS, big = []; let mask = 0;
  ops.fnArray.forEach((f, i) => {
    const a = ops.argsArray[i];
    if (f === O.paintImageXObject) big.push({ id: a[0], w: a[1], h: a[2] });
    else if (f === O.paintInlineImageXObject) big.push({ obj: a[0], w: a[0].width, h: a[0].height });
    else if (f === O.paintImageMaskXObject && a[0]) mask = Math.max(mask, a[0].width || 0);
  });
  // tarayıcı sayfayı şeritlere bölebilir: genişlik her şeritte aynıdır, çözünürlük genişlikten hesaplanır
  const inc = (page.view[2] - page.view[0]) / 72, im = big.sort((a, b) => b.w * b.h - a.w * a.h)[0];
  if (!im) return mask / inc >= 72 ? { w: mask, h: 0, dpi: mask / inc, tek: true } : null;
  // kompakt PDF: yazı ve işaretler 1 bitlik ince katmanda, kâğıt zemini düşük çözünürlüklü resimdedir
  if (mask > im.w * 1.2 && mask / inc >= 100) return { w: mask, h: 0, dpi: mask / inc, tek: false, kompakt: true };
  const r = { w: im.w, h: im.h, dpi: im.w / inc, tek: false };
  const obj = im.obj || await new Promise((res) => { const t = setTimeout(() => res(null), 5000); (im.id.startsWith('g_') ? page.commonObjs : page.objs).get(im.id, (o) => { clearTimeout(t); res(o); }); });
  if (obj && obj.kind === pdfjs.ImageKind.GRAYSCALE_1BPP) r.tek = true;
  else if (obj && obj.bitmap) r.ton = toneOfImage(obj.bitmap, im.w, im.h);
  else if (obj && obj.data) {
    const k = Math.round(obj.data.length / (im.w * im.h)), g = new Uint8Array(im.w * im.h);
    if (k >= 1) { for (let i = 0; i < g.length; i++) g[i] = k < 3 ? obj.data[i * k] : (obj.data[i * k] * 77 + obj.data[i * k + 1] * 150 + obj.data[i * k + 2] * 29) >> 8; r.ton = toneStats(g); }
  }
  return r;
}

/** Dosyanın ilk sayfalarındaki özgün görüntülerin bilgisi (okuma kanvası küçültülmüş olabilir). */
async function sourceInfo(file, n) {
  if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) {
    const b = await createImageBitmap(file, { imageOrientation: 'from-image' }), w = b.width, h = b.height, ton = toneOfImage(b, w, h);
    b.close(); return [{ w, h, dpi: Math.max(w, h) / 11.69, ton, resim: true }]; // A4 varsayımı; kendi formumuzda köşelerden hesaplanır
  }
  const pdfjs = await getPdfJs(), doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise, out = [];
  try { for (let p = 1; p <= Math.min(n, doc.numPages); p++) out.push(await pdfImage(await doc.getPage(p), pdfjs).catch((e) => { console.warn(e); return { bilinmiyor: true }; })); } finally { await doc.destroy(); }
  return out;
}

/** Tek sayfayı ölçer. src: sourceInfo kaydı (null: görüntü yok). */
export async function measure(c, src, ex, form) {
  // kenardaki gölge ve siyah şerit boş sayfayı dolu göstermesin: ortadaki bölgeye bakılır
  const ic = makeCanvas(Math.round(c.width * 0.84), Math.round(c.height * 0.84));
  ic.getContext('2d', { willReadFrequently: true }).drawImage(c, -Math.round(c.width * 0.08), -Math.round(c.height * 0.08));
  const t = toneStats(grayOf(ic));
  if (t.dolu < 0.002) return { ok: false, bos: true };
  const s = form ? await readTemplateCanvas(c, form) : await readCanvas(c, ex ? { n: ex.n, choices: ex.choices } : null);
  if (s.img) URL.revokeObjectURL(s.img);
  const k = s.kalite || {}, izli = !!(form && form.izli), ton = src && src.ton;
  const p = { ok: s.ok, error: s.error, vektor: !src, kompakt: !!(src && src.kompakt), beyaz: t.beyaz, kontrast: k.kontrast ?? t.beyaz - t.siyah, kayma: k.kayma || 0,
    // 1 bit taramada ara ton neredeyse hiç bulunmaz; gri taramada baskının kenarları bile ara tondur
    sb: !!(src && (src.tek || (ton && ton.ara < SB_ARA) || k.sb)), ara: ton ? ton.ara : null, dpi: src && src.dpi ? src.dpi : null, egim: null };
  if (s.ok) {
    Object.assign(p, markStats(s.answers));
    p.egim = izli ? Math.abs(k.egimDerece || 0) : skewOf(s.H);
    if (src && src.resim && !form) p.dpi = dpiOf(s.H, Math.max(src.w, src.h) / Math.max(c.width, c.height));
  }
  return p;
}
/** Dosyaların ilk sayfalarına bakar. Döner: { pages, fazla: bakılmayan sayfa var mı }. */
export async function tryFiles(files, ex, form, onPage) {
  const pages = []; let fazla = false;
  const DUR = new Error('dur');
  for (const f of files) {
    if (pages.length >= MAX) { fazla = true; break; }
    const src = await sourceInfo(f, MAX - pages.length).catch(() => []); // bozuk dosyanın hatasını eachPage söyler
    try {
      await eachPage(f, async (c, label, p) => {
        if (pages.length >= MAX) { fazla = true; throw DUR; } // yüzlerce sayfalık dosya bırakılsa da yalnız başına bakılır
        if (onPage) onPage(label);
        const i = p - 1; pages.push(await measure(c, i < src.length ? src[i] : { bilinmiyor: true }, ex, form));
      });
    } catch (e) { if (e !== DUR) throw e; }
  }
  return { pages, fazla };
}

/* ---------- ekran ---------- */
const MARK = { tamam: ['✓', 'uygun', 'kp-cl-tamam'], bilgi: ['i', 'bilgi', 'kp-cl-bilgi'], dikkat: ['!', 'dikkat', 'kp-cl-dikkat'], kotu: ['✕', 'düzeltin', 'kp-cl-eksik'] };

function build() {
  const box = el('details', null, 'kp-card'); box.id = 'ta-box';
  box.innerHTML = `<summary><strong>Tarayıcı ayarını dene</strong> <span class="kp-muted">büyük desteden önce bir iki kâğıtla</span></summary>
    <p>Kurşun kalemle doldurulmuş bir iki kâğıdı, desteyi tarayacağınız ayarla tarayın ve dosyayı burada seçin. Program çözünürlüğe, renk ayarına, koyuluğa ve eğikliğe bakıp ne yapmanız gerektiğini söyler.</p>
    <p class="kp-muted">Önerilen ayar: gri tonlama, 200 dpi, PDF ya da JPG. Deneme kâğıtları kaydedilmez, sonuçlara karışmaz ve bilgisayarınızdan çıkmaz.</p>
    <div class="ba-actions"><button id="ta-pick" class="ba-btn" type="button">Deneme taramasını seç</button><input id="ta-file" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" multiple hidden aria-label="Deneme taraması dosyası"></div>
    <p id="ta-state" class="kp-muted" role="status"></p>
    <div id="ta-out" hidden><h3 id="ta-verdict" class="kp-h3" tabindex="-1"></h3><ul id="ta-list" class="kp-checklist"></ul><p id="ta-note" class="kp-muted"></p></div>`;
  return box;
}

function render({ pages, fazla }) {
  const r = judge(pages), ul = $('ta-list'); ul.textContent = '';
  $('ta-verdict').textContent = r.baslik; $('ta-out').dataset.durum = r.durum;
  for (const f of r.bulgular) {
    const [m, ad, cls] = MARK[f.d], li = el('li', null, `kp-cl ${cls}`), i = el('span', m, 'kp-cl-m'), t = el('span'); li.dataset.id = f.id; li.dataset.d = f.d;
    i.setAttribute('aria-hidden', 'true');
    t.append(el('span', `${ad}: `, 'visually-hidden'), f.ne);
    if (pages.length > 1 && f.sayfalar.length < pages.length && f.d !== 'tamam') t.append(` (${f.sayfalar.join(', ')}. sayfa)`);
    if (f.yap) t.append(el('br'), el('strong', f.yap));
    li.append(i, t); ul.append(li);
  }
  $('ta-note').textContent = `${pages.length} sayfaya bakıldı${fazla ? `; denemede en çok ${MAX} sayfa kullanılır` : ''}. ${r.durum === 'tamam' ? 'Bu deneme yalnız tarama ayarına bakar; okunan cevapları yine kontrol listesinden geçirin.' : 'Ayarı değiştirdikten sonra aynı kâğıtları yeniden tarayıp bir daha deneyin.'}`;
  $('ta-out').hidden = false; $('ta-verdict').focus({ preventScroll: true });
}

let busy = false;
async function run(files) {
  if (busy || !files.length) return;
  busy = true; $('ta-pick').disabled = true; $('ta-out').hidden = true; showError($('kp-error'), null);
  try {
    const id = $('rd-exam').value, ex = (await DB.all('sinav')).find((x) => String(x.id) === id) || null;
    const form = ex && ex.formId ? (await DB.all('form')).find((x) => x.id === ex.formId) || null : null;
    render(await tryFiles(files, ex, form, (l) => { $('ta-state').textContent = `${l} inceleniyor…`; }));
  } catch (err) { console.error(err); showError($('kp-error'), err && err.message && /[çğıöşüÇĞİÖŞÜ]/.test(err.message) ? err.message : friendlyError(err)); }
  $('ta-state').textContent = ''; $('ta-pick').disabled = false; busy = false;
}

const drop = $('rd-drop');
if (drop) {
  drop.before(build());
  $('ta-pick').addEventListener('click', () => $('ta-file').click());
  $('ta-file').addEventListener('change', () => { const f = [...$('ta-file').files]; $('ta-file').value = ''; run(f); });
}
