// Ortak okuma hattı: PDF/JPG/PNG dosyası ya da kanvas → sayfa okuması. Kurum paneli kullanır.
// Hiçbir veri ağa gitmez; pdf.js aynı origin'deki vendor/ klasöründen yüklenir.
import { getPdfJs, tick, loadScript } from '../assets/js/ba.js';
import * as O from './logic.js';
import { makeCanvas, toBlob } from './form.js';

export function grayOf(c) {
  const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data, g = new Uint8Array(c.width * c.height);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
  return g;
}

/** Düzeltilmiş karekod kutusunu keser ve çözer. Karekod yoksa ya da bizim formumuza ait değilse null. */
export async function readQr(g, w, h, H) {
  try {
    if (!window.jsQR) await loadScript(new URL('../vendor/jsqr@1.4.0/jsQR.js', import.meta.url).href);
    const m = 3, cr = O.crop(g, w, h, H, { x: O.QRB.x - m, y: O.QRB.y - m, w: O.QRB.s + 2 * m, h: O.QRB.s + 2 * m }, 10);
    const rgba = new Uint8ClampedArray(cr.w * cr.h * 4);
    for (let i = 0; i < cr.g.length; i++) { rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = cr.g[i]; rgba[i * 4 + 3] = 255; }
    const code = window.jsQR(rgba, cr.w, cr.h, { inversionAttempts: 'dontInvert' });
    return code ? O.parseQr(code.data) : null;
  } catch { return null; }
}

/** Kanvastaki sayfayı okur. Döner: okuma sonucu + ad kutusu resmi + küçültülmüş tarama (inceleme için). */
export async function readCanvas(c, fallback) {
  const g = grayOf(c), r = O.readPage(g, c.width, c.height, fallback || null);
  const s = { ok: r.ok, error: r.error, w: c.width, h: c.height };
  if (r.ok) {
    Object.assign(s, { n: r.n, choices: r.choices, answers: r.answers, no: r.no, booklet: r.booklet, H: r.H, cfgOk: r.cfgOk, kalite: r.kalite });
    s.qr = await readQr(g, c.width, c.height, r.H);
    const cr = O.crop(g, c.width, c.height, r.H, { x: O.NAME.x + 0.6, y: O.NAME.y + 3.6, w: O.NAME.w - 1.2, h: O.NAME.h - 4.2 }, 4);
    const nc = makeCanvas(cr.w, cr.h), id = nc.getContext('2d').createImageData(cr.w, cr.h);
    for (let i = 0; i < cr.g.length; i++) { id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = cr.g[i]; id.data[i * 4 + 3] = 255; }
    nc.getContext('2d').putImageData(id, 0, 0); s.name = nc.toDataURL('image/png');
  }
  s.img = URL.createObjectURL(await toBlob(c, 'image/jpeg', 0.72));
  return s;
}

/** Resim ya da Blob'u okumaya uygun boyutta kanvasa çizer. */
export async function canvasOfImage(blob) {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const sc = Math.min(1, 2000 / Math.max(bmp.width, bmp.height)), c = makeCanvas(Math.round(bmp.width * sc), Math.round(bmp.height * sc)), ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(bmp, 0, 0, c.width, c.height);
  return c;
}

/**
 * Dosyanın her sayfasını sırayla verir: onPage(canvas, etiket, sayfa, toplam). PDF olmayan dosya tek sayfadır.
 * Açılamayan dosyada anlaşılır bir hata fırlatır.
 */
export async function eachPage(file, onPage) {
  const isPdf = /pdf$/i.test(file.type) || /\.pdf$/i.test(file.name);
  if (!isPdf) {
    let c;
    try { c = await canvasOfImage(file); } catch { throw new Error(`"${file.name}" açılamadı; PDF, JPG ya da PNG yükleyin.`); }
    await onPage(c, file.name, 1, 1); return 1;
  }
  let doc;
  try { const pdfjs = await getPdfJs(); doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise; }
  catch (err) {
    const t = String(err && (err.name + ' ' + err.message));
    throw new Error(/Password|encrypted/i.test(t) ? `"${file.name}" şifreli; şifresiz bir kopyasını yükleyin.` : `"${file.name}" açılamadı; dosya bozuk ya da geçerli bir PDF değil.`);
  }
  for (let p = 1; p <= doc.numPages; p++) {
    await tick();
    const page = await doc.getPage(p), v0 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: 1800 / Math.max(v0.width, v0.height) });
    const c = makeCanvas(Math.round(vp.width), Math.round(vp.height)), ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    await onPage(c, `${file.name} · s.${p}`, p, doc.numPages);
    page.cleanup();
  }
  const n = doc.numPages; await doc.destroy(); return n;
}

/** Sorunun satırını düzeltilmiş olarak kanvasa çizer; şüpheli yuvarlakları halkayla gösterir. px: tarama pikselleri. */
export function drawRow(c, s, q, px) {
  const b0 = O.placed(s, q, 0), bl = O.placed(s, q, s.choices - 1);
  const box = { x: b0[0] - 10, y: b0[1] - 4, w: bl[0] - b0[0] + 15, h: 8 }, ppm = 640 / box.w;
  c.width = 640; c.height = Math.round(box.h * ppm);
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
    if (a.sc[k] < O.MAYBE) continue;
    const b = O.placed(s, q, k); x.strokeStyle = a.sc[k] >= O.FILL ? (a.st === 'cift' ? '#d93025' : '#1f9d55') : '#e08a00';
    x.beginPath(); x.arc((b[0] - box.x) * ppm, (b[1] - box.y) * ppm, (O.geom(s.n).r + 0.7) * ppm, 0, Math.PI * 2); x.stroke();
  }
}
/** Taramanın piksellerini çözer (inceleme kesiti için). */
export async function pixelsOf(s) {
  const im = new Image(); im.src = s.img; await im.decode();
  const c = makeCanvas(s.w, s.h), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, s.w, s.h);
  return x.getImageData(0, 0, s.w, s.h).data;
}
