// Cevap kâğıdının çizimi, PDF olarak üretilmesi ve deneme için örnek (doldurulmuş) kâğıt üretimi.
// Hiçbir veri ağa gitmez.
import { PW, PH, NAME, LET, BOOKS, formPrims, bubble, digitBubble, bookletBubble } from './logic.js';
import { loadScript } from '../assets/js/ba.js';

const VENDOR = new URL('../vendor/', import.meta.url).href;
/** Karekod metnini modül tablosuna çevirir: { size, data } (qrcode kütüphanesi, yerelden yüklenir). */
export async function qrModules(text) {
  if (!window.QRCode) await loadScript(`${VENDOR}qrcode@1.5.1/qrcode.min.js`);
  const m = window.QRCode.create(text, { errorCorrectionLevel: 'M' }).modules, data = new Uint8Array(m.size * m.size);
  for (let r = 0; r < m.size; r++) for (let c = 0; c < m.size; c++) data[r * m.size + c] = m.get(r, c) ? 1 : 0;
  return { size: m.size, data };
}

export const makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/** Formu verilen çözünürlükte (ppm: milimetre başına piksel) kanvasa çizer. opts.booklet: kitapçık türü alanı. */
export function drawForm(ctx, n, choices, title, ppm, opts) {
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, PW * ppm, PH * ppm);
  for (const p of formPrims(n, choices, title, opts)) {
    if (p.t === 'rect') {
      if (p.fill) { ctx.fillStyle = p.fill; ctx.fillRect(p.x * ppm, p.y * ppm, p.w * ppm, p.h * ppm); }
      if (p.stroke) { ctx.strokeStyle = p.stroke; ctx.lineWidth = p.sw * ppm; ctx.strokeRect(p.x * ppm, p.y * ppm, p.w * ppm, p.h * ppm); }
    } else if (p.t === 'circle') {
      ctx.beginPath(); ctx.arc(p.cx * ppm, p.cy * ppm, p.r * ppm, 0, Math.PI * 2);
      if (p.fill) { ctx.fillStyle = p.fill; ctx.fill(); }
      if (p.stroke) { ctx.strokeStyle = p.stroke; ctx.lineWidth = p.sw * ppm; ctx.stroke(); }
    } else {
      ctx.fillStyle = p.color; ctx.font = `${p.weight} ${p.size * ppm}px Arial, Helvetica, sans-serif`;
      ctx.textAlign = p.anchor === 'end' ? 'right' : p.anchor === 'middle' ? 'center' : 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(p.s, p.x * ppm, p.y * ppm);
    }
  }
}

export const toBlob = (c, type, q) => new Promise((r) => c.toBlob(r, type, q));

/** Kanvası PDF sayfası olarak saklanacak JPEG'e çevirir: { w, h, jpg }. Çok sayfalı işte kanvasın belleği hemen boşalır. */
export async function pageJpeg(c, q = 0.95) {
  const b = await toBlob(c, 'image/jpeg', q);
  if (!b) throw new Error('Sayfa görüntüsü oluşturulamadı; bilgisayarın belleği yetmemiş olabilir.');
  const out = { w: c.width, h: c.height, jpg: new Uint8Array(await b.arrayBuffer()) };
  c.width = c.height = 0;
  return out;
}

/** Çok sayfalı A4 PDF: her sayfa JPEG olarak gömülür (yazı tipi bağımlılığı olmasın diye). pages: kanvas ya da pageJpeg çıktısı. */
export async function pagesPdf(canvases, q = 0.95) {
  const enc = new TextEncoder(), parts = [], offs = []; let len = 0;
  const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (i, s) => { offs[i] = len; put(`${i} 0 obj\n${s}\nendobj\n`); };
  const N = canvases.length, kids = [];
  for (let i = 0; i < N; i++) kids.push(`${3 + i * 3} 0 R`);
  put('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${N} >>`);
  for (let i = 0; i < N; i++) {
    const c = canvases[i], pg = 3 + i * 3, im = pg + 1, ct = pg + 2;
    const { jpg, w, h } = c.jpg ? c : { jpg: new Uint8Array(await (await toBlob(c, 'image/jpeg', q)).arrayBuffer()), w: c.width, h: c.height };
    obj(pg, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`);
    offs[im] = len;
    put(`${im} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`);
    put(jpg); put('\nendstream\nendobj\n');
    const cs = 'q 595.28 0 0 841.89 0 0 cm /Im0 Do Q';
    obj(ct, `<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`);
  }
  const total = 3 + N * 3, xr = len; let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let i = 1; i < total; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
  put(`${x}trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

/** Tek sayfalık A4 form PDF'i (300 dpi). */
export async function formPdf(n, choices, title, opts) {
  const ppm = 300 / 25.4, c = makeCanvas(Math.round(PW * ppm), Math.round(PH * ppm));
  drawForm(c.getContext('2d'), n, choices, title, ppm, opts);
  return pagesPdf([c]);
}

/**
 * Öğrenci listesinden her öğrenciye adı basılı, numarası kodlanmış form (200 dpi, öğrenci başına bir sayfa).
 * Öğrencide qr (karekod metni) varsa forma karekod da basılır.
 */
export async function studentFormsPdf(n, choices, title, students, opts = {}, onProgress) {
  const ppm = 200 / 25.4, pages = [];
  for (let i = 0; i < students.length; i++) {
    const c = makeCanvas(Math.round(PW * ppm), Math.round(PH * ppm)), st = { ...students[i], exam: students[i].exam || title };
    if (st.qr) st.qrm = await qrModules(st.qr);
    drawForm(c.getContext('2d'), n, choices, title, ppm, { ...opts, student: st });
    pages.push(await pageJpeg(c, 0.9)); // kanvas tutulmaz: yüzlerce öğrencide bellek dolmasın
    if (onProgress) onProgress(i + 1, students.length);
    if (i % 10 === 9) await new Promise((r) => setTimeout(r, 0));
  }
  return pagesPdf(pages);
}

/** Tohumlu rastgele sayı üreteci (örnekler her seferinde aynı çıksın). */
export function rng(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

/**
 * Doldurulmuş ve taranmış gibi görünen örnek kâğıt üretir (150 dpi).
 * o: { name, no, rot (derece), scale, dx, dy, dbl (çift işaretlenecek soru), faint (soluk işaretlenecek soru), erase,
 *      booklet ('A'–'D': kitapçıklı form basılır ve o yuvarlak işaretlenir; '-': alan basılır ama boş bırakılır),
 *      books (4: dört kitapçıklı düzen) }
 * Döner: { canvas, truth } — truth[q]: 0..4 şık, -1 boş, -2 çift işaret.
 */
export function sample(n, choices, key, seed, o = {}) {
  const R = rng(seed), ppm = 150 / 25.4, W = Math.round(PW * ppm), H = Math.round(PH * ppm), c = makeCanvas(W, H), x = c.getContext('2d');
  drawForm(x, n, choices, o.title || 'Örnek sınav', ppm, { booklet: o.booklet ? (o.books === 4 ? 4 : true) : false, student: o.student });
  const mark = (p, rad, al) => { x.fillStyle = `rgba(40,42,48,${al})`; x.beginPath(); x.arc((p[0] + (R() - .5) * .5) * ppm, (p[1] + (R() - .5) * .5) * ppm, rad * ppm, 0, Math.PI * 2); x.fill(); };
  const truth = [];
  for (let q = 0; q < n; q++) {
    const kk = LET.indexOf(key[q]), r = R();
    let pick = r < 0.74 ? kk : r < 0.9 ? (kk + 1 + Math.floor(R() * (choices - 1))) % choices : -1;
    if (o.dbl && q === o.dbl) { mark(bubble(q, 0, n), 1.9, 0.85); mark(bubble(q, 2, n), 1.9, 0.85); truth.push(-2); continue; }
    if (o.faint && q === o.faint && pick >= 0) { mark(bubble(q, pick, n), 1.8, 0.24); truth.push(pick); continue; }
    if (pick >= 0) { mark(bubble(q, pick, n), (n > 100 ? 0.88 : 1) * 1.75 + R() * 0.3, 0.7 + R() * 0.25); if (o.erase && R() < 0.08) mark(bubble(q, (pick + 1) % choices, n), 1.8, 0.07); }
    truth.push(pick);
  }
  if (o.booklet && BOOKS.includes(o.booklet)) mark(bookletBubble(BOOKS.indexOf(o.booklet), o.books === 4 ? 4 : 2), o.books === 4 ? 1.75 : 1.9, 0.85);
  const no = o.no || ''; for (let i = 0; i < no.length; i++) mark(digitBubble(i, +no[i]), 1.6, 0.85);
  x.fillStyle = '#1c2a55'; x.font = `italic ${5.2 * ppm}px "Segoe Print","Bradley Hand","Comic Sans MS",cursive`; x.textAlign = 'left';
  x.fillText(o.name || '', (NAME.x + 4) * ppm, (NAME.y + 9.6) * ppm);
  const out = makeCanvas(W, H), y = out.getContext('2d'); y.fillStyle = '#fdfdfb'; y.fillRect(0, 0, W, H);
  y.translate(W / 2 + (o.dx || 0), H / 2 + (o.dy || 0)); y.rotate((o.rot || 0) * Math.PI / 180); y.scale(o.scale || 0.97, o.scale || 0.97); y.drawImage(c, -W / 2, -H / 2);
  return { canvas: out, truth };
}
