// Zamanlama izli form okuyucusunun sentetik tarama testi (Node, tarayıcı gerekmez):
//   node tests/optik-zamanlama.node.mjs [kâğıt sayısı]
// Her kâğıt farklı eğiklik, ölçek, kayma, çözünürlük, gürültü, ışık eğimi ve işaret türleriyle üretilir;
// okunan cevaplar beklenenle karşılaştırılır. Gerçek tarama testinin yerini tutmaz, motorun mantığını sınar.
import { zamanlamaOku, sablonDenetle, puanla } from '../web/optik-okuma/zamanlama-okuyucu.js';

export const SABLON = {
  ad: 'Örnek cihaz formu (135 soru)', satirSayisi: 60, satirAdimi: 4.233, kolonAdimi: 4.233, ilkKolon: 12, kenar: 'sol',
  alanlar: [
    { tur: 'numara', ad: 'Öğrenci no', hane: 8, satir: 0, kolon: 0 },
    { tur: 'kitapcik', ad: 'Kitapçık', secenek: ['A', 'B'], satir: 11, kolon: 0 },
    { tur: 'cevap', ad: 'Türkçe', bas: 1, adet: 45, sik: 5, satir: 14, kolon: 0 },
    { tur: 'cevap', ad: 'Matematik', bas: 46, adet: 45, sik: 5, satir: 14, kolon: 8 },
    { tur: 'cevap', ad: 'Fen', bas: 91, adet: 45, sik: 5, satir: 14, kolon: 16 },
  ],
};
const IZ_X = 8, Y0 = 22, IZ_EN = 5, IZ_BOY = 1.5, R_DOLU = 1.45, R_HALKA = 1.65;

function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
function gauss(r) { return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r()); }

/** Kâğıdın planı: her hücrenin koyuluğu ve beklenen okuma. */
// "surekli" kipi (node tests/optik-zamanlama.node.mjs 60 surekli): koyuluk ayrık aralıklardan değil sürekli dağılımdan
// gelir; okuyucu eşiklerine yakın işaretler de çıkar. 0,30'un altındaki işaretin "işaretli mi boş mu" olduğu insan için de
// belirsizdir: orada okunan şık, boş ya da kuyruk kabul; başka bir şık okunması her koyulukta hatadır.
const SUREKLI = process.argv[3] === 'surekli';
// "belirsiz" sınırı okuyucunun eşiğinden bağımsız seçilebilsin diye parametre: node … 60 surekli 0.20
const BELIRSIZ = +(process.argv[4] || 0.3);
// panelde karar kuyruğuna düşen durumlar: şüpheli, silinti (panelde şüpheli) ve çift işaret (logic.js reviewQueue)
const KUYRUK = new Set(['supheli', 'silinti', 'cift']);
function plan(r) {
  const T = SABLON, hucre = new Map(), beklenen = [];
  const koy = (satir, kolon, v) => hucre.set(satir + ':' + kolon, v);
  let no = ''; for (let c = 0; c < 8; c++) { const d = Math.floor(r() * 10); no += d; koy(T.alanlar[0].satir + d, c, 0.8); }
  const bk = r() < 0.5 ? 0 : 1; koy(11, bk, 0.8);
  const turler = { tek: 0, bos: 0, soluk: 0, silinti: 0, cift: 0 }, belirsiz = [];
  for (const f of T.alanlar.filter((a) => a.tur === 'cevap')) for (let i = 0; i < f.adet; i++) {
    const q = f.bas - 1 + i, satir = f.satir + i, x = r(), pick = Math.floor(r() * 5);
    let alt = (pick + 1 + Math.floor(r() * 4)) % 5, tur;
    if (x < 0.08) tur = 'bos'; else if (x < 0.14) tur = 'soluk'; else if (x < 0.19) tur = 'silinti'; else if (x < 0.22) tur = 'cift'; else tur = 'tek';
    turler[tur]++;
    const kalem = SUREKLI ? 0.12 + r() * 0.83 : 0.62 + r() * 0.3;
    if (SUREKLI && (tur === 'tek' || tur === 'silinti' || tur === 'cift') && kalem < BELIRSIZ) belirsiz[q] = 'ABCDE'[pick];
    if (tur === 'tek') { koy(satir, f.kolon + pick, kalem); beklenen[q] = 'ABCDE'[pick]; }
    if (tur === 'soluk') { koy(satir, f.kolon + pick, 0.36 + r() * 0.08); beklenen[q] = 'ABCDE'[pick]; }
    if (tur === 'silinti') { koy(satir, f.kolon + pick, kalem); koy(satir, f.kolon + alt, SUREKLI ? 0.04 + r() * Math.min(0.3, kalem * 0.6) : 0.12 + r() * 0.08); beklenen[q] = 'ABCDE'[pick]; }
    if (tur === 'cift') { koy(satir, f.kolon + pick, kalem); koy(satir, f.kolon + alt, kalem * (0.9 + r() * 0.1)); beklenen[q] = '*'; }
    if (tur === 'bos') beklenen[q] = '';
  }
  return { hucre, beklenen, no, booklet: 'AB'[bk], turler, belirsiz };
}

/** Planı piksellere döker. Döner: {g, w, h}. */
function ciz(P, o) {
  // tarayıcı camı A4'ten biraz büyük (216 × 303 mm); kâğıt camın içinde kayar, döner
  const pxmm = o.dpi / 25.4, w = Math.round(216 * pxmm), h = Math.round(303 * pxmm), g = new Uint8Array(w * h);
  const c = Math.cos(o.aci), s = Math.sin(o.aci), cx = 105, cy = 148.5, r = rng(o.seed ^ 0x9e37);
  const kullanilan = new Set(); for (const f of SABLON.alanlar) for (const k of hucreler(f)) kullanilan.add(k);
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    // görüntü pikseli → kâğıt mm (ters dönüşüm: kayma, ölçek, dönme; isteğe bağlı 180°)
    let x = (px / pxmm - 3 - o.dx - cx) / o.olcek, y = (py / pxmm - 3 - o.dy - cy) / o.olcek;
    let mx = c * x + s * y + cx, my = -s * x + c * y + cy;
    if (o.ters) { mx = 210 - mx; my = 297 - my; }
    let v = mx < 0 || my < 0 || mx > 210 || my > 297 ? 238 : 246; // kâğıt dışı: cam kapağı
    const ri = Math.round((my - Y0) / SABLON.satirAdimi);
    if (ri >= 0 && ri < SABLON.satirSayisi) {
      const ry = Y0 + ri * SABLON.satirAdimi;
      if (Math.abs(mx - IZ_X) < IZ_EN / 2 && Math.abs(my - ry) < IZ_BOY / 2) v = 22;
      else {
        const ki = Math.round((mx - IZ_X - SABLON.ilkKolon) / SABLON.kolonAdimi);
        if (ki >= 0 && kullanilan.has(ri + ':' + ki)) {
          const kx = IZ_X + SABLON.ilkKolon + ki * SABLON.kolonAdimi, d = Math.hypot(mx - kx, my - ry);
          const dk = P.hucre.get(ri + ':' + ki) || 0;
          if (dk && d < R_DOLU) v = 246 - dk * (246 - 28) * (0.9 + 0.1 * r());
          else if (Math.abs(d - R_HALKA) < 0.11) v = 175; // basılı yuvarlak çevresi (açık renk)
        }
      }
    }
    // yazı ve leke gürültüsü: rastgele küçük koyu noktalar (iz bölgesinin dışında)
    if (mx > 30 && r() < 0.0004) v = 90;
    g[py * w + px] = v;
  }
  // ışık eğimi, gürültü, 3x3 bulanıklık
  const out = new Uint8Array(w * h);
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    let s9 = 0, n = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = px + i, Y = py + j; if (X >= 0 && Y >= 0 && X < w && Y < h) { s9 += g[Y * w + X]; n++; } }
    const isik = 1 - o.golge * (px / w) * (py / h);
    out[py * w + px] = Math.max(0, Math.min(255, Math.round((s9 / n) * isik + gauss(r) * o.gurultu)));
  }
  return { g: out, w, h };
}
function hucreler(f) {
  const out = [];
  if (f.tur === 'cevap') for (let i = 0; i < f.adet; i++) for (let k = 0; k < f.sik; k++) out.push((f.satir + i) + ':' + (f.kolon + k));
  if (f.tur === 'numara') for (let cc = 0; cc < f.hane; cc++) for (let d = 0; d < 10; d++) out.push((f.satir + d) + ':' + (f.kolon + cc));
  if (f.tur === 'kitapcik') f.secenek.forEach((_, k) => out.push(f.satir + ':' + (f.kolon + k)));
  return out;
}

const N = Number(process.argv[2] || 24);
const den = sablonDenetle(SABLON);
if (den.hatalar.length) { console.error('Şablon hatalı:', den.hatalar); process.exit(1); }
let bosKagit = 0, hataliKagit = 0, belirsizSay = 0, belirsizSonuc = {}, toplam = 0, dogru = 0, yanlisOk = 0, noOk = 0, bkOk = 0, okunan = 0, isaretliKacan = 0, supheliler = 0, yakalanan = 0, sessizHata = 0;
const hataTur = {};
const sure0 = Date.now();
for (let k = 0; k < N; k++) {
  const r = rng(1000 + k * 7919);
  const o = {
    seed: 1000 + k, dpi: [150, 200, 300][k % 3], aci: (r() * 2 - 1) * 3 * Math.PI / 180, olcek: 0.97 + r() * 0.06,
    dx: (r() * 2 - 1) * 2.5, dy: (r() * 2 - 1) * 2.5, gurultu: 4 + r() * 6, golge: r() * 0.25, ters: k % 5 === 4,
  };
  const P = plan(r), img = ciz(P, o), R = zamanlamaOku(img.g, img.w, img.h, SABLON);
  if (!R.ok) { console.log(`kâğıt ${k + 1}: OKUNAMADI — ${R.error}`, o); continue; }
  okunan++;
  if (R.no === P.no) noOk++; else console.log(`kâğıt ${k + 1}: numara ${R.no} ≠ ${P.no}`);
  if (R.booklet === P.booklet) bkOk++;
  const sessiz0 = sessizHata, bos0 = belirsizSonuc['boş'] || 0;
  P.beklenen.forEach((b, q) => {
    toplam++; const a = R.answers[q].a;
    if (P.belirsiz[q]) { belirsizSay++; const t = KUYRUK.has(R.answers[q].s) ? 'kuyruk' : a === P.belirsiz[q] ? 'şık' : a === '' ? 'boş' : 'başka'; belirsizSonuc[t] = (belirsizSonuc[t] || 0) + 1; if (t !== 'başka') { dogru++; return; } }
    if (KUYRUK.has(R.answers[q].s)) supheliler++;
    if (a === b) dogru++;
    else if (KUYRUK.has(R.answers[q].s)) yakalanan++; // yanlış ama incelemeye düştü
    else {
      sessizHata++;
      const t = b === '' ? 'bos' : b === '*' ? 'cift' : 'isaret';
      hataTur[t + '→' + (a || 'boş')] = (hataTur[t + '→' + (a || 'boş')] || 0) + 1;
      if (b && b !== '*' && a && a !== '*') yanlisOk++; // en kötüsü: başka şık okundu
      if (b && !a) isaretliKacan++;
    }
  });
  if (sessizHata > sessiz0) hataliKagit++;
  if ((belirsizSonuc['boş'] || 0) > bos0) bosKagit++;
  if (k < 3) console.log(`kâğıt ${k + 1}: dpi ${o.dpi}, eğiklik ${R.kalite.egimDerece}°, ölçülen dpi ${R.kalite.dpi}, ters ${R.kalite.ters}, eşik ${R.esik}, ${R.uyarilar.join(' | ')}`);
}
const oran = (a, b) => (b ? (100 * a / b).toFixed(2) : '–') + '%';
console.log(`\nKâğıt: ${N}, okunan: ${okunan}, süre: ${((Date.now() - sure0) / 1000).toFixed(1)} sn`);
console.log(`Soru kararı doğruluğu (kendiliğinden): ${oran(dogru, toplam)} (${dogru}/${toplam})`);
console.log(`İnceleme sonrası doğruluk (şüpheliler kullanıcıya sorulur): ${oran(dogru + yakalanan, toplam)}; sessiz hata: ${sessizHata} (${oran(sessizHata, toplam)})`);
console.log(`Başka şık okunan (en ağır hata): ${yanlisOk}; işaretli olup boş okunan: ${isaretliKacan}; incelemeye düşen: ${supheliler}`);
console.log(`Öğrenci no: ${oran(noOk, okunan)}, kitapçık: ${oran(bkOk, okunan)}`);
console.log('Hata türleri:', hataTur);
console.log(`Kâğıt düzeyi: sessiz hatalı kâğıt ${hataliKagit}/${okunan}${SUREKLI ? `; belirsiz koyulukta (<${BELIRSIZ}) işaret: ${belirsizSay} → ${JSON.stringify(belirsizSonuc)}; belirsiz bir işareti sessizce boş okunan kâğıt: ${bosKagit}/${okunan}` : ''}`);
// dayanıklılık: (1) üç zamanlama izi silik → aralıktan tamamlanmalı, (2) yanlış şablon → okunmamalı, açık hata vermeli
{
  const r = rng(424242), P = plan(r);
  const o = { seed: 7, dpi: 200, aci: 0.01, olcek: 1, dx: 0, dy: 0, gurultu: 5, golge: 0.1, ters: false };
  const img = ciz(P, o), pxmm = 200 / 25.4;
  for (const satir of [5, 30, 47]) { // izin bulunduğu dikdörtgeni kâğıt rengine boya
    const yc = (3 + 22 + satir * 4.233) * pxmm, xc = (3 + 8) * pxmm;
    for (let y = Math.round(yc - 12); y < yc + 12; y++) for (let x = Math.round(xc - 30); x < xc + 30; x++) img.g[y * img.w + x] = 246;
  }
  const R1 = zamanlamaOku(img.g, img.w, img.h, SABLON);
  const ok1 = R1.ok && R1.answers.every((a, q) => a.a === P.beklenen[q] || KUYRUK.has(a.s) || (P.belirsiz[q] && (a.a === '' || a.a === P.belirsiz[q])));
  console.log(`Silik iz testi: ${ok1 ? 'geçti' : 'KALDI'} (${R1.ok ? R1.uyarilar.join(' | ') : R1.error})`);
  const R2 = zamanlamaOku(img.g, img.w, img.h, Object.assign({}, SABLON, { satirSayisi: 48, alanlar: SABLON.alanlar.slice(0, 2) }));
  console.log(`Yanlış şablon testi: ${!R2.ok ? 'geçti' : 'KALDI'} (${R2.error || 'okundu'})`);
  if (!ok1 || R2.ok) process.exit(1);
}
// basit puanlama denetimi
const p = puanla([{ a: 'A' }, { a: 'B' }, { a: '' }, { a: 'C' }, { a: 'D' }, { a: 'E' }], ['A', 'C', 'D', 'C', 'A', 'B'], 4);
if (p.D !== 2 || p.Y !== 3 || p.B !== 1 || p.net !== 1.25) { console.error('puanla hatalı', p); process.exit(1); }
// sürekli kipte kendiliğinden doğruluk ölçüt değildir (eşik yakınındaki işaretler bilerek kuyruğa düşer): sessiz hata ve
// başka şık okunması sıfır olmalı
const basarili = SUREKLI ? okunan === N && sessizHata === 0 && yanlisOk === 0 && noOk === okunan
  : okunan === N && dogru / toplam >= 0.995 && sessizHata / toplam <= 0.001 && yanlisOk === 0 && noOk === okunan;
console.log(basarili ? 'SONUÇ: GEÇTİ' : 'SONUÇ: KALDI');
process.exit(basarili ? 0 : 1);
