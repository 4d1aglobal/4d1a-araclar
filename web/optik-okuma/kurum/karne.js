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
    // derslerin soru aralıkları (cevaplar ders ders gösterilir)
    ...(cevaplar && (exam.sections || []).length ? { b: exam.sections.map((x) => [x.from, x.to]) } : {}),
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

/** Puan türü adı ("LGS puanı (yaklaşık)") kısa kutu başlığına ve açıklama notuna ayrılır. */
export function scoreLabel(p) {
  const m = /^(.*?)\s*\((.*)\)\s*$/.exec(p || ''), ek = m ? m[2].replace(/^yaklaşık[;,]?\s*/, '') : '';
  return { ad: (m ? m[1] : p) || 'Puan', not: `Puan tahminidir, resmî puan değildir${ek ? ` (${ek})` : ''}.` };
}
/** Cevapların satırları: ders ders, satırda en çok per soru. Eski bağlantılarda aralık yoktur, ders adı yazılmaz. */
export function answerRows(d, per) {
  const n = d.c[1].length, out = [];
  const add = (ad, from, to) => { for (let f = from; f <= to; f += per) out.push({ ad: f === from ? ad : '', from: f, to: Math.min(to, f + per - 1) }); };
  let next = 1;
  (d.b || []).map(([from, to], i) => [from, Math.min(to, n), (d.d[i] || [''])[0]]).sort((x, y) => x[0] - y[0]).forEach(([from, to, ad]) => {
    if (from > next) add('', next, from - 1); // hiçbir derse girmeyen sorular da görünür
    if (to >= Math.max(from, next)) { add(ad, Math.max(from, next), to); next = to + 1; }
  });
  if (next <= n) add('', next, n);
  return out;
}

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
    const { data: d, link } = items[idx]; let pg = doc.addPage([W, H]);
    const text = (s, x, y, o = {}) => {
      const fnt = o.bold ? bold : reg, size = o.size || 10, str = String(s ?? '');
      const w = fnt.widthOfTextAtSize(str, size), xx = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x;
      pg.drawText(str, { x: xx, y, size, font: fnt, color: o.color || ink });
    };
    const width = (s, size, b) => (b ? bold : reg).widthOfTextAtSize(String(s ?? ''), size);
    /** Metni verilen genişliğe sığdırır: önce punto küçülür (min'e kadar), yine sığmazsa sonu "…" olur. */
    const fitted = (s, x, y, max, o = {}) => {
      let size = o.size || 10, str = String(s ?? '');
      while (size > (o.min || size) && width(str, size, o.bold) > max) size -= 0.5;
      if (width(str, size, o.bold) > max) { while (str.length > 1 && width(str + '…', size, o.bold) > max) str = str.slice(0, -1); str = str.trimEnd() + '…'; }
      text(str, x, y, { ...o, size });
    };
    // başlık
    let y = H - M;
    if (logoImg) { const s = Math.min(46 / logoImg.height, 120 / logoImg.width); pg.drawImage(logoImg, { x: M, y: y - 46, width: logoImg.width * s, height: logoImg.height * s }); }
    const hx = logoImg ? M + 130 : M;
    fitted(d.k || 'Sınav sonucu', hx, y - 16, W - M - hx, { bold: true, size: 15, min: 10, color: acc });
    const gun = d.s.t ? ' · ' + new Date(d.s.t).toLocaleDateString('tr-TR') : ''; let ad = d.s.a; // uzun ad kısalır, tarih hep görünür
    if (width(ad + gun, 9) > W - M - hx) { while (ad.length > 1 && width(`${ad}…${gun}`, 9) > W - M - hx) ad = ad.slice(0, -1).trimEnd(); ad += '…'; }
    fitted(ad + gun, hx, y - 34, W - M - hx, { size: 11, min: 9 });
    y -= 62; pg.drawRectangle({ x: M, y, width: W - 2 * M, height: 1.2, color: acc });
    // öğrenci
    y -= 22; fitted(d.o.a || '—', M, y, W - 2 * M, { bold: true, size: 14, min: 11 });
    text(`Öğrenci no: ${d.o.n}${d.o.c ? '   ·   Sınıf: ' + d.o.c : ''}`, M, y - 16, { size: 10, color: mute });
    // özet kutuları
    y -= 50;
    const tiles = [['Doğru', d.t.D], ['Yanlış', d.t.Y], ['Boş', d.t.B], ['Net', fmt(d.t.n)]];
    if (d.t.p != null) tiles.push([scoreLabel(d.s.p).ad, fmt(d.t.p)]);
    if (d.y) tiles.push(['Yazılı', d.y[3] ? 'eksik' : fmt(d.y[0])], [`Toplam / ${Math.round(d.y[2])}`, d.y[3] ? '–' : fmt(d.y[1])]);
    if (d.t.sk) tiles.push(['Kurum sırası', `${d.t.sk} / ${d.t.kN}`]);
    if (d.t.ss) tiles.push(['Şube sırası', `${d.t.ss} / ${d.t.sN}`]);
    const tw = (W - 2 * M - (tiles.length - 1) * 6) / tiles.length;
    tiles.forEach(([l, v], i) => {
      const x = M + i * (tw + 6);
      pg.drawRectangle({ x, y: y - 34, width: tw, height: 44, borderColor: line, borderWidth: 1, color: rgb(0.97, 0.975, 0.98) });
      fitted(l, x + 5, y - 4, tw - 9, { size: 7.5, min: 6, color: mute });
      fitted(v, x + 5, y - 24, tw - 9, { bold: true, size: 13, min: 8 });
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
      fitted(r[0], cols[0], y, 205, { size: 9.5, min: 8 });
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
    y -= 6;
    // tablonun notları
    const note = (s, size = 8) => { y -= 12; fitted(s, M, y, W - 2 * M, { size, min: 6.5, color: mute }); };
    if (d.d.some((r) => r[6] != null && r[4] < r[6])) note('Kırmızı net, kurum ortalamasının altındadır.');
    if (d.t.p != null) note(scoreLabel(d.s.p).not);
    if (d.ip) note('İptal edilen sorular puana katılmadı, kalan soruların değeri yeniden hesaplandı; tablodaki ders netleri ham nettir.');
    if (d.u) note(`${d.u} soru otomatik okunup kâğıda bakılmadan kabul edildi (doğrulanmadı).`);
    // sağ sütun: veli bağlantısının karekodu; sol sütun: gelişim ve kazanımlar
    // çok uzun bağlantı (çok soru, çok kazanım) karekoda sığmayabilir: karne karekodsuz çıkar, öteki karneler etkilenmez
    let qr = null; if (link) { try { qr = window.QRCode.create(link, { errorCorrectionLevel: 'L' }); } catch { qr = null; } }
    const QS = 124, lw = W - 2 * M - (qr ? QS + 24 : 0), top = y;
    let qrBottom = top;
    if (qr) {
      const n = qr.modules.size, cell = QS / n, qx = W - M - QS, qy = top - 14 - QS;
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.modules.get(r, c)) pg.drawRectangle({ x: qx + c * cell, y: qy + QS - (r + 1) * cell, width: cell + 0.05, height: cell + 0.05, color: ink });
      text('Telefonda açmak için okutun', qx + QS / 2, qy - 10, { size: 7.5, color: mute, align: 'center' });
      qrBottom = qy - 12;
    }
    // gelişim
    if (d.g.length > 1) {
      y -= 22; text('Son denemelerdeki net', M, y, { bold: true, size: 10.5 });
      const gh = 70, gy = y - 8 - gh, max = Math.max(...d.g.map((g) => g[2] || 0), 1);
      pg.drawRectangle({ x: M, y: gy, width: lw, height: gh, borderColor: line, borderWidth: 0.8 });
      const step = lw / d.g.length;
      d.g.forEach((g, i) => {
        const bh = Math.max(0, g[2]) / max * (gh - 18), bw = Math.min(step * 0.5, 60), cx = M + (i + 0.5) * step;
        pg.drawRectangle({ x: cx - bw / 2, y: gy + 4, width: bw, height: bh, color: i === d.g.length - 1 ? acc : rgb(0.68, 0.74, 0.84) });
        text(fmt(g[2]), cx, gy + 7 + bh, { size: 7, align: 'center' });
        fitted(g[0], cx, gy - 9, step - 4, { size: 6.5, min: 5.5, color: mute, align: 'center' });
        if (g[1]) text(new Date(g[1]).toLocaleDateString('tr-TR'), cx, gy - 17, { size: 6, color: mute, align: 'center' });
      });
      y = gy - 18;
    }
    // zayıf kazanımlar
    if (d.zx) { y -= 20; fitted('Kazanım analizi bu kitapçık için yapılamadı (kitapçık anahtarı elle girildi).', M, y, lw, { size: 9, min: 7, color: mute }); }
    if (d.z.length) {
      y -= 22; text('Tekrar edilmesi önerilen kazanımlar', M, y, { bold: true, size: 10.5 });
      text('başarı', M + lw, y, { size: 7.5, color: mute, align: 'right' });
      for (const [k, p] of d.z) { y -= 14; fitted(`• ${k}`, M + 4, y, lw - 36, { size: 9, min: 7 }); text(`%${p}`, M + lw, y, { size: 9, color: p < 50 ? red : mute, align: 'right' }); }
    }
    y = Math.min(y, qrBottom);
    const foot = () => text('Bu karne kurum tarafından 4D1A Optik Okuma ile bilgisayarda hazırlanmıştır.', M, 26, { size: 6.5, color: mute });
    // cevaplar: ders ders, satırda en çok 40 soru
    const [ans, key] = d.c;
    if (key && ans) {
      const lines = answerRows(d, 40), left = lines.some((l) => l.ad) ? 104 : 26, cw = (W - 2 * M - left) / 40;
      let rh = Math.min(30, (y - 50 - 40) / lines.length);
      if (rh < 23) { foot(); pg = doc.addPage([W, H]); y = H - M + 14; fitted(`${d.o.a || d.o.n} · ${d.s.a}`, M, y - 14, W - 2 * M, { size: 9, color: mute }); y -= 14; rh = 30; }
      y -= 26; text('Cevaplar', M, y, { bold: true, size: 10.5 });
      text('Üstte öğrencinin cevabı (yeşil doğru, kırmızı yanlış, · boş, × çift işaret), altta doğru cevap.', M + 60, y, { size: 7.5, color: mute });
      y -= 22;
      for (const l of lines) {
        if (y < 48) { foot(); pg = doc.addPage([W, H]); y = H - M - 20; }
        if (l.ad) fitted(l.ad, M, y, left - 24, { size: 8.5, min: 7, bold: true });
        for (let q = l.from; q <= l.to; q++) {
          const x = M + left + (q - l.from + 0.5) * cw, a = ans[q - 1] || ' ', k = key[q - 1], ok = a === k, blank = a === ' ';
          if (q === l.from || (q % 5 === 0 && q !== l.from + 1)) text(q, x, y + 9.5, { size: 5.5, color: mute, align: 'center' });
          text(blank ? '·' : a === '*' ? '×' : a, x, y, { size: 8.5, bold: true, align: 'center', color: k === '-' || blank ? mute : ok ? green : red });
          text(k === '-' ? '–' : k, x, y - 9, { size: 7, align: 'center', color: mute });
        }
        y -= rh;
      }
    }
    foot();
    if (onProgress) onProgress(idx + 1, items.length);
    if (idx % 10 === 9) await new Promise((r) => setTimeout(r, 0));
  }
  return new Blob([await doc.save({ useObjectStreams: false })], { type: 'application/pdf' });
}
