// Panel PDF'leri için küçük sayfa yazıcı (pdf-lib + DejaVu): metin, çizgi, tablo; taşınca yeni sayfa.
import { loadScript, getPdfLib } from '../../assets/js/ba.js';
import { loadFonts } from './karne.js';

const VENDOR = new URL('../../vendor/', import.meta.url).href;

/** pdf-lib ile sayfa yazıcı: metin, çizgi, tablo; taşınca yeni sayfa. */
export async function pdfWriter(title) {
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
    const size = o.size || 8.5, hh = size + 6.5, rh = o.rh || hh, xs = []; let x = M;
    const total = cols.reduce((s, c) => s + c.w, 0), k = (W - 2 * M) / total;
    cols.forEach((c) => { xs.push(x); x += c.w * k; });
    const cell = (v, ci, y, b, color) => { const c = cols[ci], cw = c.w * k - 6; if (c.align === 'right') w.text(v, xs[ci] + c.w * k - 3, y, { size, bold: b, color, align: 'right', max: cw }); else w.text(v, xs[ci] + 3, y, { size, bold: b, color, max: cw }); };
    const header = () => { w.pg.drawRectangle({ x: M, y: w.y - hh + 3, width: W - 2 * M, height: hh, color: C.band }); cols.forEach((c, ci) => cell(c.t, ci, w.y - hh + 7.5, true, C.mute)); w.y -= hh; };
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
