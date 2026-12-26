// Karne (PDF) ve veli bağlantısı. Veli bağlantısı sonucu adresin # kısmında sıkıştırılmış olarak taşır;
// tarayıcılar # sonrasını sunucuya göndermez, bu yüzden sonuç hiçbir sunucuya ulaşmaz.
import { deflateSync, inflateSync, strToU8, strFromU8 } from '../../vendor/fflate@0.8.3/fflate.browser.mjs';
import { getPdfLib, loadScript } from '../../assets/js/ba.js';

const VENDOR = new URL('../../vendor/', import.meta.url).href;
const b64u = (u8) => { let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = (s) => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/')); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };

/** Karne verisini bağlantıya sığacak kadar kısaltır ve sıkıştırır. */
export function encodeReport(o) { return b64u(deflateSync(strToU8(JSON.stringify(o)), { level: 9 })); }
export function decodeReport(s) { return JSON.parse(strFromU8(inflateSync(unb64u(s)))); }

const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
/**
 * Bir öğrencinin karne verisi (kısa alan adlarıyla; bağlantı ve PDF aynı veriyi kullanır).
 * k: kurum adı, s: sınav, o: öğrenci, t: toplam, d: dersler, g: gelişim, z: zayıf kazanımlar, c: cevaplar/anahtar
 */
export function reportData({ kurum, exam, row, avgSube, avgKurum, progress, weak, scoreName, cevaplar = true }) {
  const ev = row.ev;
  return {
    v: 1, k: kurum || '', s: { a: exam.ad, t: exam.tarih || '', p: scoreName || '' },
    o: { a: row.ad || '', n: row.no, c: row.sinif || '' },
    t: { D: ev.D, Y: ev.Y, B: ev.B, n: r2(ev.net), p: r2(ev.puan), sk: row.sira || null, kN: row.kurumN || null, ss: row.subeSira || null, sN: row.subeN || null, so: r2(avgSube.net), ko: r2(avgKurum.net) },
    d: ev.secs.map((x, i) => [x.name, x.D, x.Y, x.B, r2(x.net), r2(avgSube.secs[i]), r2(avgKurum.secs[i])]),
    g: (progress || []).slice(-6).map((p) => [p.ad, p.tarih, r2(p.net)]),
    z: (weak || []).slice(0, 5).map((w) => [w.kod, Math.round(w.oran * 100)]),
    c: cevaplar ? [row.answers, row.key || ''] : ['', ''],
    // toplu kabulle doğrulanmadan sayılan soru sayısı (karnede belirtilir)
    u: row.dogrulanmadi || 0,
    // iptal edilen soru varsa ve puan "kalan sorular yeniden ölçeklenir" kuralıyla hesaplandıysa: ders netleri ham haldedir
    ip: exam.iptalKural === 'olcekle' && Object.values(exam.iptal || {}).some((q) => q && q.length) ? 1 : 0,
    // geçerlilik: bağlantı 180 gün sonra veli sayfasında açılmaz (bağlantı adresin kendisinde taşındığı için silinemez;
    // süre sınırı, yıllar sonra eline geçen birinin sonucu kolayca görmesini önler)
    x: Date.now() + 180 * 864e5,
  };
}

/** Veli bağlantısı: karne sayfası + # içinde veri. Kurulu programda sayfanın adresi (app://) velide açılmayacağı için sitedeki karne sayfası verilir. */
const KARNE = /^https?:/.test(import.meta.url) ? new URL('../karne/', import.meta.url).href : 'https://araclar.4d1a.com/optik-okuma/karne/';
export function parentLink(data) { return KARNE + '#' + encodeReport(data); }

const fmt = (x) => (x == null ? '–' : Number(x).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
let fonts = null;
export async function loadFonts() {
  if (fonts) return fonts;
  const get = (n) => fetch(`${VENDOR}fonts/dejavu-sans@2.37/${n}`).then((r) => { if (!r.ok) throw new Error('Yazı tipi yüklenemedi.'); return r.arrayBuffer(); });
  const [regular, bold] = await Promise.all([get('DejaVuSans.ttf'), get('DejaVuSans-Bold.ttf')]);
  fonts = { regular, bold };
  return fonts;
}

/**
 * Karneleri tek PDF'te üretir (öğrenci başına bir A4 sayfa). items: [{ data, link }].
 * logo: isteğe bağlı PNG/JPEG data URL.
 */
export async function reportsPdf(items, { logo } = {}, onProgress) {
  const PDFLib = await getPdfLib();
  await loadScript(`${VENDOR}pdf-lib-fontkit@1.1.1/fontkit.umd.min.js`);
  await loadScript(`${VENDOR}qrcode@1.5.1/qrcode.min.js`);
  const f = await loadFonts(), { rgb } = PDFLib;
  const doc = await PDFLib.PDFDocument.create();
  doc.registerFontkit(window.fontkit);
  doc.setProducer('4D1A Optik Okuma'); doc.setCreator('araclar.4d1a.com'); doc.setTitle('Sınav karneleri');
  const reg = await doc.embedFont(f.regular, { subset: true }), bold = await doc.embedFont(f.bold, { subset: true });
  let logoImg = null;
  if (logo) { try { const bytes = unb64u(logo.split(',')[1].replace(/\+/g, '-').replace(/\//g, '_')); logoImg = /png/.test(logo) ? await doc.embedPng(bytes) : await doc.embedJpg(bytes); } catch { logoImg = null; } }
  const ink = rgb(0.1, 0.12, 0.16), mute = rgb(0.42, 0.45, 0.5), line = rgb(0.82, 0.84, 0.87), acc = rgb(0.11, 0.23, 0.45), red = rgb(0.75, 0.15, 0.12), green = rgb(0.1, 0.5, 0.25);
  const W = 595.28, H = 841.89, M = 40;
  for (let idx = 0; idx < items.length; idx++) {
    const { data: d, link } = items[idx], pg = doc.addPage([W, H]);
    const text = (s, x, y, o = {}) => {
      const fnt = o.bold ? bold : reg, size = o.size || 10, str = String(s ?? '');
      const w = fnt.widthOfTextAtSize(str, size), xx = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x;
      pg.drawText(str, { x: xx, y, size, font: fnt, color: o.color || ink });
    };
    // başlık
    let y = H - M;
    if (logoImg) { const s = Math.min(46 / logoImg.height, 120 / logoImg.width); pg.drawImage(logoImg, { x: M, y: y - 46, width: logoImg.width * s, height: logoImg.height * s }); }
    const hx = logoImg ? M + 130 : M;
    text(d.k || 'Sınav sonucu', hx, y - 16, { bold: true, size: 15, color: acc });
    text(`${d.s.a}${d.s.t ? ' · ' + new Date(d.s.t).toLocaleDateString('tr-TR') : ''}`, hx, y - 34, { size: 11 });
    y -= 62; pg.drawRectangle({ x: M, y, width: W - 2 * M, height: 1.2, color: acc });
    // öğrenci
    y -= 22; text(d.o.a || '—', M, y, { bold: true, size: 14 });
    text(`Öğrenci no: ${d.o.n}${d.o.c ? '   ·   Sınıf: ' + d.o.c : ''}`, M, y - 16, { size: 10, color: mute });
    // özet kutuları
    y -= 50;
    const tiles = [['Doğru', d.t.D], ['Yanlış', d.t.Y], ['Boş', d.t.B], ['Net', fmt(d.t.n)]];
    if (d.t.p != null) tiles.push([d.s.p || 'Puan', fmt(d.t.p)]);
    if (d.y) tiles.push(['Yazılı', d.y[3] ? 'eksik' : fmt(d.y[0])], [`Toplam / ${Math.round(d.y[2])}`, d.y[3] ? '–' : fmt(d.y[1])]);
    if (d.t.sk) tiles.push(['Kurum sırası', `${d.t.sk} / ${d.t.kN}`]);
    if (d.t.ss) tiles.push(['Şube sırası', `${d.t.ss} / ${d.t.sN}`]);
    const tw = (W - 2 * M - (tiles.length - 1) * 6) / tiles.length;
    tiles.forEach(([l, v], i) => {
      const x = M + i * (tw + 6);
      pg.drawRectangle({ x, y: y - 34, width: tw, height: 44, borderColor: line, borderWidth: 1, color: rgb(0.97, 0.975, 0.98) });
      text(l, x + 6, y - 4, { size: 7.5, color: mute });
      text(v, x + 6, y - 24, { bold: true, size: 13 });
    });
    // ders tablosu
    y -= 62;
    const cols = [M, M + 190, M + 240, M + 285, M + 330, M + 385, M + 450, W - M];
    const head = ['Ders', 'Doğru', 'Yanlış', 'Boş', 'Net', 'Şube ort.', 'Kurum ort.'];
    head.forEach((h, i) => text(h, i ? cols[i + 1] - 4 : cols[0], y, { bold: true, size: 8.5, color: mute, align: i ? 'right' : 'left' }));
    y -= 6; pg.drawRectangle({ x: M, y, width: W - 2 * M, height: 0.8, color: line });
    const rows = d.d.length ? d.d : [['Toplam', d.t.D, d.t.Y, d.t.B, d.t.n, d.t.so, d.t.ko]];
    for (const r of rows) {
      y -= 15;
      text(r[0], cols[0], y, { size: 9.5 });
      [r[1], r[2], r[3]].forEach((v, i) => text(v, cols[i + 2] - 4, y, { size: 9.5, align: 'right' }));
      text(fmt(r[4]), cols[5] - 4, y, { size: 9.5, bold: true, align: 'right', color: r[6] != null && r[4] < r[6] ? red : ink });
      text(fmt(r[5]), cols[6] - 4, y, { size: 9.5, align: 'right', color: mute });
      text(fmt(r[6]), cols[7] - 4, y, { size: 9.5, align: 'right', color: mute });
      pg.drawRectangle({ x: M, y: y - 5, width: W - 2 * M, height: 0.5, color: line });
    }
    if (d.d.length) {
      y -= 16; text('Toplam', cols[0], y, { size: 9.5, bold: true });
      [d.t.D, d.t.Y, d.t.B].forEach((v, i) => text(v, cols[i + 2] - 4, y, { size: 9.5, bold: true, align: 'right' }));
      text(fmt(d.t.n), cols[5] - 4, y, { size: 9.5, bold: true, align: 'right' });
      text(fmt(d.t.so), cols[6] - 4, y, { size: 9.5, align: 'right', color: mute });
      text(fmt(d.t.ko), cols[7] - 4, y, { size: 9.5, align: 'right', color: mute });
    }
    // gelişim
    if (d.g.length > 1) {
      y -= 34; text('Son denemelerdeki net', M, y, { bold: true, size: 10.5 });
      const gx = M, gw = W - 2 * M - 120, gh = 70, gy = y - 12 - gh, max = Math.max(...d.g.map((g) => g[2] || 0), 1);
      pg.drawRectangle({ x: gx, y: gy, width: gw, height: gh, borderColor: line, borderWidth: 0.8 });
      const step = gw / d.g.length;
      d.g.forEach((g, i) => {
        const bh = Math.max(0, g[2]) / max * (gh - 18), bx = gx + i * step + step * 0.25;
        pg.drawRectangle({ x: bx, y: gy + 4, width: step * 0.5, height: bh, color: i === d.g.length - 1 ? acc : rgb(0.68, 0.74, 0.84) });
        text(fmt(g[2]), bx + step * 0.25, gy + 7 + bh, { size: 7, align: 'center' });
        text(String(g[0]).slice(0, 14), bx + step * 0.25, gy - 9, { size: 6.5, color: mute, align: 'center' });
      });
      y = gy - 14;
    }
    // zayıf kazanımlar
    if (d.t.p != null) { y -= 16; text('Puan tahminidir, resmî puan değildir.', M, y, { size: 8, color: mute }); }
    if (d.ip) { y -= 14; text('İptal edilen sorular puana katılmadı, kalan soruların değeri yeniden hesaplandı; tablodaki ders netleri ham nettir.', M, y, { size: 8, color: mute }); }
    if (d.u) { y -= 14; text(`${d.u} soru otomatik okunup kâğıda bakılmadan kabul edildi (doğrulanmadı).`, M, y, { size: 8, color: mute }); }
    if (d.zx) { y -= 22; text('Kazanım analizi bu kitapçık için yapılamadı (kitapçık anahtarı elle girildi).', M, y, { size: 9, color: mute }); }
    if (d.z.length) {
      y -= 22; text('Tekrar edilmesi önerilen kazanımlar', M, y, { bold: true, size: 10.5 });
      for (const [k, p] of d.z) { y -= 14; text(`• ${String(k).slice(0, 80)}`, M + 4, y, { size: 9 }); text(`%${p}`, W - M - 130, y, { size: 9, color: p < 50 ? red : mute, align: 'right' }); }
    }
    // cevaplar
    const [ans, key] = d.c;
    if (key && ans) {
      y -= 28; text('Cevaplar', M, y, { bold: true, size: 10.5 });
      text('Yeşil doğru, kırmızı yanlış, gri boş. Altta doğru cevap.', M + 60, y, { size: 8, color: mute });
      const per = 30, cw = (W - 2 * M - 130) / per;
      for (let i = 0; i < key.length; i++) {
        const r = Math.floor(i / per), cIdx = i % per, x = M + cIdx * cw, yy = y - 16 - r * 34;
        const a = ans[i] || ' ', k = key[i], ok = a === k, blank = a === ' ';
        if (cIdx === 0) text(String(i + 1), x - 2, yy + 10, { size: 5.5, color: mute });
        text(blank ? '·' : a === '*' ? '×' : a, x + cw / 2, yy, { size: 9, bold: true, align: 'center', color: k === '-' ? mute : blank ? mute : ok ? green : red });
        text(k === '-' ? '–' : k, x + cw / 2, yy - 11, { size: 7.5, align: 'center', color: mute });
      }
      y -= 16 + Math.ceil(key.length / per) * 34;
    }
    // QR: veli bağlantısı
    // çok uzun bağlantı (çok soru, çok kazanım) karekoda sığmayabilir: karne karekodsuz çıkar, öteki karneler etkilenmez
    let qr = null; if (link) { try { qr = window.QRCode.create(link, { errorCorrectionLevel: 'L' }); } catch { qr = null; } }
    if (qr) {
      const n = qr.modules.size, size = 108, cell = size / n, qx = W - M - size, qy = M + 20;
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.modules.get(r, c)) pg.drawRectangle({ x: qx + c * cell, y: qy + size - (r + 1) * cell, width: cell + 0.05, height: cell + 0.05, color: ink });
      text('Sonucu telefonda açmak için okutun', qx + size / 2, qy - 10, { size: 7, color: mute, align: 'center' });
    }
    text('Puanlar yaklaşıktır; resmî sınav puanı standart sapmayla hesaplanır. Bu karne kurum tarafından 4D1A Optik Okuma ile bilgisayarda hazırlanmıştır.', M, M, { size: 6.5, color: mute });
    if (onProgress) onProgress(idx + 1, items.length);
    if (idx % 10 === 9) await new Promise((r) => setTimeout(r, 0));
  }
  return new Blob([await doc.save({ useObjectStreams: false })], { type: 'application/pdf' });
}
