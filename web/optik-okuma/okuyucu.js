// Ortak okuma hattı: PDF/JPG/PNG dosyası ya da kanvas → sayfa okuması. Kurum paneli kullanır.
// Hiçbir veri ağa gitmez; pdf.js aynı origin'deki vendor/ klasöründen yüklenir.
import { getPdfJs, tick, loadScript } from '../assets/js/ba.js';
import * as O from './logic.js';
import { makeCanvas as domCanvas, toBlob } from './form.js';
import { readWithTemplate, grayFromRgba, templateInfo, fieldCenters, fieldRadius } from './sablon-okuyucu.js';
import { izliSablon, izliOku } from './zamanlama-okuyucu.js';

// okuma işçisinde (okuma-iscisi.js) DOM yoktur: kanvas ve betik yükleme oradaki karşılıklarıyla yapılır
const ISCI = typeof document === 'undefined';
const makeCanvas = ISCI ? (w, h) => new OffscreenCanvas(w, h) : domCanvas;
const loadLib = (url) => (ISCI ? import(url) : loadScript(url));
const pixelsIn = (c) => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;

export const grayOf = (c) => grayFromPixels(pixelsIn(c), c.width, c.height);
export function grayFromPixels(d, w, h) {
  const g = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
  return g;
}

/** Kare pencereli yumuşatma (r: yarıçap, piksel). */
function boxBlur(g, w, h, r) {
  const pass = (src, n, m, at) => {
    const o = new Uint8Array(src.length);
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      let s = 0, c = 0;
      for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) { s += src[at(k, j)]; c++; }
      o[at(i, j)] = s / c;
    }
    return o;
  };
  return pass(pass(g, w, h, (i, j) => j * w + i), h, w, (i, j) => i * w + j);
}

/** Düzeltilmiş karekod kutusunu keser ve çözer. Karekod yoksa ya da bizim formumuza ait değilse null. */
export async function readQr(g, w, h, H) {
  try {
    if (!globalThis.jsQR) await loadLib(new URL('../vendor/jsqr@1.4.0/jsQR.js', import.meta.url).href);
    const m = 3, box = { x: O.QRB.x - m, y: O.QRB.y - m, w: O.QRB.s + 2 * m, h: O.QRB.s + 2 * m };
    // Gürültülü, gölgeli ya da kıvrık taramada ilk deneme tutmazsa kesit yumuşatılıp farklı ölçeklerde yeniden denenir.
    for (const [ppm, soft] of [[10, 0], [10, 3], [8, 2], [14, 5], [6, 1], [12, 2]]) {
      const cr = O.crop(g, w, h, H, box, ppm), px = soft ? boxBlur(cr.g, cr.w, cr.h, soft) : cr.g;
      const rgba = new Uint8ClampedArray(cr.w * cr.h * 4);
      for (let i = 0; i < px.length; i++) { rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = px[i]; rgba[i * 4 + 3] = 255; }
      const code = globalThis.jsQR(rgba, cr.w, cr.h, { inversionAttempts: 'dontInvert' }), qr = code ? O.parseQr(code.data) : null;
      if (qr) return qr;
    }
    return null;
  } catch { return null; }
}

/** Kesilen ad kutusunu PNG adresine çevirir (sayfa kapanana kadar listede durur). */
async function nameImage(cr) {
  const nc = makeCanvas(cr.w, cr.h), x = nc.getContext('2d'), id = x.createImageData(cr.w, cr.h);
  for (let i = 0; i < cr.g.length; i++) { id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = cr.g[i]; id.data[i * 4 + 3] = 255; }
  x.putImageData(id, 0, 0);
  if (!ISCI) return nc.toDataURL('image/png');
  const u = new Uint8Array(await (await nc.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = '';
  for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return `data:image/png;base64,${btoa(t)}`;
}
const addImage = async (s, c) => Object.assign(s, { iz: izOf(pixelsIn(c), c.width, c.height), img: URL.createObjectURL(await toBlob(c, 'image/jpeg', 0.72)) });
/** Sayfa görüntüsünün parmak izi: aynı dosya yeniden okutulunca aynı sayfa olduğu bununla anlaşılır. px: RGBA pikseller. */
export function izOf(px, w, h) {
  const d = new Uint32Array(px.buffer); let a = 2166136261, b = 5381;
  for (let i = 0; i < d.length; i++) { a = Math.imul(a ^ d[i], 16777619); b = Math.imul((b << 5 | b >>> 27) ^ d[i], 1540483477); }
  return `${w}x${h}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
}

/** Kanvastaki sayfayı okur. Döner: okuma sonucu + ad kutusu resmi + küçültülmüş tarama (inceleme için). */
export const readCanvas = async (c, fallback) => addImage(await readPixels(grayOf(c), c.width, c.height, fallback), c);
/** Gri sayfayı okur; readCanvas'ın tarama görüntüsü (img) dışındaki bütün sonucu. */
export async function readPixels(g, w, h, fallback) {
  const r = O.readPage(g, w, h, fallback || null);
  const s = { ok: r.ok, error: r.error, w, h };
  if (r.ok) {
    Object.assign(s, { n: r.n, choices: r.choices, answers: r.answers, no: r.no, noUzun: r.noUzun, booklet: r.booklet, H: r.H, cfgOk: r.cfgOk, kalite: r.kalite });
    if (!fallback || fallback.karekod !== false) s.qr = await readQr(g, w, h, r.H); // tek sınav sayfasının formunda karekod yoktur
    s.name = await nameImage(O.crop(g, w, h, r.H, { x: O.NAME.x + 0.6, y: O.NAME.y + 3.6, w: O.NAME.w - 1.2, h: O.NAME.h - 4.2 }, 4));
  }
  return s;
}

/** Kanvastaki sayfayı bir yayınevi formu şablonuyla okur. Döner: readCanvas ile aynı biçim (+ geo, inceleme için). */
export const readTemplateCanvas = async (c, tpl) => addImage(await readTemplatePixels(pixelsIn(c), c.width, c.height, tpl), c);
/** RGBA pikselleri şablonla okur; tarama görüntüsü (img) dışındaki bütün sonuç. */
export async function readTemplatePixels(d, w, h, tpl) {
  const g = grayFromRgba(d, w, h, tpl.kanal);
  // köşe karesi olmayan, kenarında zamanlama izi bulunan cihaz formu
  const r = tpl.izli ? izliOku(g, w, h, izliSablon(tpl, fieldCenters, fieldRadius)) : readWithTemplate(g, w, h, tpl);
  const s = { ok: r.ok, error: r.error, w: w, h: h };
  if (r.ok) {
    Object.assign(s, { n: r.n, choices: r.choices, answers: r.answers, no: r.no, noUzun: r.noUzun, booklet: r.booklet, H: r.H, cfgOk: true, geo: r.geo, marks: r.marks, warn: r.warn || undefined, kalite: r.kalite, formId: tpl.id });
    const ad = tpl.izli ? null : templateInfo(tpl).ad; // izli formda şablon pikseli görüntü pikseli değil; ad kutusu kesilmez
    if (ad) {
      const box = { x: Math.min(ad.p1[0], ad.p2[0]), y: Math.min(ad.p1[1], ad.p2[1]), w: Math.abs(ad.p2[0] - ad.p1[0]), h: Math.abs(ad.p2[1] - ad.p1[1]) };
      if (box.w > 4 && box.h > 4) {
        // ad kutusu her zaman gri tonla kesilir (kırmızı kanal mavi tükenmez kalemi de soldurabilir)
        const gg = tpl.kanal === 'kirmizi' ? grayFromRgba(d, w, h, '') : g;
        s.name = await nameImage(O.crop(gg, w, h, r.H, box, Math.min(4, 420 / box.w)));
      }
    }
  }
  return s;
}

/** Resim ya da Blob'u okumaya uygun boyutta kanvasa çizer. */
export async function canvasOfImage(blob) {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const sc = Math.min(1, 2000 / Math.max(bmp.width, bmp.height)), c = makeCanvas(Math.round(bmp.width * sc), Math.round(bmp.height * sc)), ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c;
}

export const openError = (name) => new Error(`"${name}" açılamadı; PDF, JPG ya da PNG yükleyin.`);
/**
 * Dosyanın her sayfasını sırayla verir: onPage(canvas, etiket, sayfa, toplam). PDF olmayan dosya tek sayfadır.
 * Açılamayan dosyada anlaşılır bir hata fırlatır.
 */
export async function eachPage(file, onPage) {
  const isPdf = /pdf$/i.test(file.type) || /\.pdf$/i.test(file.name);
  if (!isPdf) {
    let c;
    try { c = await canvasOfImage(file); } catch { throw openError(file.name); }
    await onPage(c, file.name, 1, 1); return 1;
  }
  let doc;
  try { const pdfjs = await getPdfJs(); doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise; }
  catch (err) {
    const t = String(err && (err.name + ' ' + err.message));
    throw new Error(/Password|encrypted/i.test(t) ? `"${file.name}" şifreli; şifresiz bir kopyasını yükleyin.` : `"${file.name}" açılamadı; dosya bozuk ya da geçerli bir PDF değil.`);
  }
  // okuma yarıda kesilse de (durdurma, hata) belge bellekten atılır
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      await tick();
      const page = await doc.getPage(p), v0 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: 1800 / Math.max(v0.width, v0.height) });
      const c = makeCanvas(Math.round(vp.width), Math.round(vp.height)), ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      await onPage(c, `${file.name} · s.${p}`, p, doc.numPages);
      page.cleanup();
    }
    return doc.numPages;
  } finally { await doc.destroy(); }
}

/** Sorunun satırını düzeltilmiş olarak kanvasa çizer; şüpheli yuvarlakları halkayla gösterir. px: tarama pikselleri. */
export function drawRow(c, s, q, px) {
  // yayınevi formunda (s.geo) şık merkezleri şablondan gelir; kendi formumuzda milimetre düzeninden
  const G = s.geo && s.geo[q], ctr = (k) => (G ? G.c[k] : O.placed(s, q, k)), rad = G ? G.r : O.geom(s.n).r;
  const pts = Array.from({ length: s.choices }, (_, k) => ctr(k)).filter(Boolean);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), pad = rad * 2.2;
  // kendi formumuzda soru numarası da görünsün diye solda 10 mm pay
  const box = G ? { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad } : { x: Math.min(...xs) - 10, y: Math.min(...ys) - 4 };
  box.w = Math.max(...xs) - box.x + (G ? pad : 5); box.h = Math.max(...ys) - box.y + (G ? pad : 4);
  const ppm = 640 / box.w;
  c.width = 640; c.height = Math.max(40, Math.round(box.h * ppm));
  const x = c.getContext('2d'), id = x.createImageData(c.width, c.height);
  for (let yy = 0; yy < c.height; yy++) for (let xx = 0; xx < c.width; xx++) {
    const p = O.project(s.H, box.x + (xx + 0.5) / ppm, box.y + (yy + 0.5) / ppm), ix = Math.round(p[0]), iy = Math.round(p[1]), o = (yy * c.width + xx) * 4;
    if (ix < 0 || iy < 0 || ix >= s.w || iy >= s.h) { id.data[o] = id.data[o + 1] = id.data[o + 2] = 255; }
    else { const k = (iy * s.w + ix) * 4; id.data[o] = px[k]; id.data[o + 1] = px[k + 1]; id.data[o + 2] = px[k + 2]; }
    id.data[o + 3] = 255;
  }
  x.putImageData(id, 0, 0);
  const a = s.answers[q]; x.lineWidth = 3;
  for (let k = 0; k < s.choices; k++) {
    if (!(a.sc[k] >= O.MAYBE)) continue;
    const b = ctr(k); if (!b) continue;
    x.strokeStyle = a.sc[k] >= O.FILL ? (a.st === 'cift' ? '#d93025' : '#1f9d55') : '#e08a00';
    x.beginPath(); x.arc((b[0] - box.x) * ppm, (b[1] - box.y) * ppm, (G ? rad * 1.25 : rad + 0.7) * ppm, 0, Math.PI * 2); x.stroke();
  }
}
/** Taramanın piksellerini çözer (inceleme kesiti için). */
export async function pixelsOf(s) {
  const im = new Image(); im.src = s.img; await im.decode();
  const c = makeCanvas(s.w, s.h), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, s.w, s.h);
  return x.getImageData(0, 0, s.w, s.h).data;
}
