// Bütün okuyucuların (kendi formumuz, yayınevi, izli form, yoklama) benzetimle ölçümü. Tarayıcı gerekmez.
//   node formlar-hepsi.mjs plan <klasör> <kâğıt sayısı> <tohum>   formların çizimini ve doldurma planını yazar
//   python3 hepsi.py <klasör> <tohum>                              kâğıtları doldurur ve "tarar"
//   node formlar-hepsi.mjs oku <klasör> [-e] [-n] [form...]           okur, form türüne ve koşula göre özetler
// Benzetimdir; gerçek kalem ve tarayıcı doğrulaması değildir. Formlar uydurmadır, hiçbir yayınevinin formu değildir.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

const KOK = process.env.OPTIK || fileURLToPath(new URL('../../web/optik-okuma/', import.meta.url)); // başka sürümü ölçmek için OPTIK=<klasör>/
const al = (f) => import(join(KOK, f));
const PX = 8; // şablon pikseli / mm

/* ---------- uydurma yayınevi formları (mm) ---------- */
const DUZEN = {
  yayin: { n: 90, per: 30, x0: [30, 88, 146], y0: 108, dx: 5, dy: 5.7, r: 1.9, no: { x0: 140, y0: 34, dx: 6, dy: 5.6 }, bk: [[80, 60], [88, 60]] },
  izli: { n: 80, per: 40, x0: [40.8, 40.8 + 4.233 * 12], y0: 22 + 4.233 * 18, dx: 4.233, dy: 4.233, r: 1.6, no: { x0: 40.8 + 4.233 * 20, y0: 22, dx: 4.233, dy: 4.233 }, bk: [[40.8, 22 + 4.233 * 6], [40.8 + 4.233 * 2, 22 + 4.233 * 6]] },
};
const FORMLAR = {
  kendi: { tur: 'kendi', n: 80 }, 'yayin-renkli': { tur: 'yayin', renk: '#dcdcdc' }, 'yayin-siyah': { tur: 'yayin', renk: '#404040' },
  'izli-renkli': { tur: 'izli', renk: '#dcdcdc' }, 'izli-siyah': { tur: 'izli', renk: '#404040' }, yoklama: { tur: 'yoklama', n: 52 },
};
function yayineviPrims(F) {
  const D = DUZEN[F.tur], p = [], c = F.renk, b = (x, y, t) => p.push({ t: 'circle', cx: x, cy: y, r: D.r, stroke: c, sw: 0.22 }, { t: 'text', x, y: y + 0.8, s: t, size: 2.2, color: c, anchor: 'middle' });
  if (F.tur === 'yayin') for (const [x, y] of [[10, 10], [200, 10], [200, 287], [10, 287]]) p.push({ t: 'rect', x: x - 2.5, y: y - 2.5, w: 5, h: 5, fill: '#000' });
  else for (let i = 0; i < 60; i++) p.push({ t: 'rect', x: 5.5, y: 22 + 4.233 * i - 0.75, w: 5, h: 1.5, fill: '#000' });
  for (let q = 0; q < D.n; q++) { const [x, y] = soru(D, q, 0); p.push({ t: 'text', x: x - 3.5, y: y + 0.9, s: String(q + 1), size: 2.5, color: '#000', anchor: 'end' }); for (let k = 0; k < 5; k++) b(...soru(D, q, k), 'ABCDE'[k]); }
  for (let i = 0; i < 6; i++) for (let d = 0; d < 10; d++) b(D.no.x0 + D.no.dx * i, D.no.y0 + D.no.dy * d, String(d));
  D.bk.forEach((q, k) => b(...q, 'AB'[k]));
  return p;
}
const soru = (D, q, k) => [D.x0[Math.floor(q / D.per)] + D.dx * k, D.y0 + D.dy * (q % D.per)];

async function plan(kls, adet, tohum) {
  const L = await al('logic.js'), H = await al('dogruluk/hesap.js'), Y = await al('kurum/yoklama.js'), { rng } = await al('form.js');
  mkdirSync(kls, { recursive: true });
  for (const [ad, F] of Object.entries(FORMLAR)) {
    const D = DUZEN[F.tur], n = D ? D.n : F.n, R = rng(tohum * 977 + 13), out = { ad, tur: F.tur, n, planlar: [] };
    if (D) out.prims = yayineviPrims(F);
    else if (F.tur === 'kendi') out.prims = L.formPrims(n, 5, 'Benzetim', { booklet: true });
    else { const nos = Array.from({ length: n }, (_, i) => String(1000 + i)); out.prims = Y.yoklamaPrims({ sinif: '8-A', tarih: '2026-12-23', ders: 'Etüt', nos }, new Map(nos.map((x) => [x, 'Örnek Öğrenci'])), 0, null); }
    for (let i = 1; i <= adet; i++) {
      const p = H.plan(`T${tohum}${ad}`, i, n, F.tur === 'yoklama' ? 3 : 5);
      if (F.tur === 'yoklama') { p.items = p.items.map((it) => (R() < 0.75 ? { kind: 'bos', pick: -1, alt: -1 } : it)); Object.assign(p, { r: 2.2, noPos: [], pos: p.items.map((_, q) => [0, 1, 2].map((k) => Y.rowBubble(q, k))), yazi: [70, 37, 30] }); }
      else if (D) Object.assign(p, { r: D.r, noR: D.r, bkR: D.r, pos: p.items.map((_, q) => [0, 1, 2, 3, 4].map((k) => soru(D, q, k))), noPos: [...p.no].map((d, j) => [D.no.x0 + D.no.dx * j, D.no.y0 + D.no.dy * +d]), bkPos: D.bk['AB'.indexOf(p.booklet)], yazi: [70, 14, 40] });
      else Object.assign(p, { r: L.geom(n).r, pos: p.items.map((_, q) => [0, 1, 2, 3, 4].map((k) => L.bubble(q, k, n))), noPos: [...p.no].map((d, j) => L.digitBubble(j, +d)), bkPos: L.bookletBubble('AB'.indexOf(p.booklet), 2) });
      out.planlar.push(p);
    }
    if (D) { // elle tıklanarak tanımlanan şablon: köşe noktalarında ~0,1 mm hata
      const j = () => (R() - 0.5) * 0.2, P = ([x, y]) => [(x + j()) * PX, (y + j()) * PX], al2 = [];
      for (let s = 0; s * D.per < n; s++) al2.push({ tur: 'cevap', bas: s * D.per + 1, adet: D.per, sik: 5, p1: P(soru(D, s * D.per, 0)), p2: P(soru(D, s * D.per, 4)), p3: P(soru(D, s * D.per + D.per - 1, 0)) });
      al2.push({ tur: 'numara', hane: 6, p1: P([D.no.x0, D.no.y0]), p2: P([D.no.x0 + 5 * D.no.dx, D.no.y0]), p3: P([D.no.x0, D.no.y0 + 9 * D.no.dy]) }, { tur: 'kitapcik', secenek: 'AB', p1: P(D.bk[0]), p2: P(D.bk[1]) });
      out.sablon = { ad, tw: 210 * PX, th: 297 * PX, alanlar: al2 };
      if (F.tur === 'yayin') out.sablon.isaretler = [[10, 10], [200, 10], [200, 287], [10, 287]].map(([x, y]) => ({ x: x * PX, y: y * PX, a: 1600 }));
      else out.sablon.izli = { izler: Array.from({ length: 60 }, (_, i) => ({ x: 8 * PX, y: (22 + 4.233 * i) * PX })), kenar: 'sol', adim: 4.233 * PX };
    }
    writeFileSync(join(kls, ad + '.json'), JSON.stringify(out));
  }
}

/* ---------- okuma ---------- */
function pgm(f) {
  const b = readFileSync(f), m = /^P5\s(\d+) (\d+)\s255\s/.exec(b.subarray(0, 40).toString('latin1'));
  return { w: +m[1], h: +m[2], g: new Uint8Array(b.subarray(m[0].length, m[0].length + m[1] * m[2])) };
}
async function okuBir(kls, ad, i, F) {
  const L = await al('logic.js'), S = await al('sablon-okuyucu.js'), Z = await al('zamanlama-okuyucu.js'), Y = await al('kurum/yoklama.js');
  const { g, w, h } = pgm(join(kls, `${ad}-${i}.pgm`));
  if (F.tur === 'kendi') return L.readPage(g, w, h, null);
  if (F.tur === 'izli') return Z.izliOku(g, w, h, Z.izliSablon(F.sablon, S.fieldCenters, S.fieldRadius), L.FILL);
  if (F.tur === 'yayin') { if (!F.sablon.imza) { const t = pgm(join(kls, `${ad}-bos.pgm`)); F.sablon.imza = S.templateSignature(t.g, t.w, t.h); } return S.readWithTemplate(g, w, h, F.sablon); }
  const r = L.readPage(g, w, h, { n: 1, choices: 4 }); if (!r.ok) return r;
  const m = Y.readMarks(g, w, h, r.H, F.n);
  return { ok: true, no: '', booklet: '', answers: m.map((x) => ({ pick: x.st === '?' ? -1 : 'YGI'.indexOf(x.st), st: x.supheli ? 'supheli' : x.st === 'V' ? 'bos' : 'ok', sc: x.sc })) };
}
async function oku(kls, arg) {
  const H = await al('dogruluk/hesap.js'), ayrinti = arg.includes('-e'), neden = arg.includes('-n'), NE = {}, sec = arg.filter((x) => x[0] !== '-');
  const kosul = JSON.parse(readFileSync(join(kls, 'kosullar.json'))), isler = [], N = 4;
  const adlar = Object.keys(FORMLAR).filter((a) => (!sec.length || sec.includes(a)) && existsSync(join(kls, a + '.json')));
  for (const a of adlar) for (let i = 1; kosul[`${a}-${i}`]; i++) isler.push([a, i]);
  const sonuc = (await Promise.all(Array.from({ length: N }, (_, k) => new Promise((ok, no) => { const W = new Worker(fileURLToPath(import.meta.url), { workerData: { kls, isler: isler.filter((_, j) => j % N === k) } }); W.on('message', ok); W.on('error', no); })))).flat();
  const bos = () => ({ kagit: 0, red: 0, n: 0, dogru: 0, kuyruk: 0, hata: 0, bosN: 0, bosK: 0, noHata: 0, noK: 0, bkHata: 0 }), T = {}, ek = (k, r) => { const t = (T[k] = T[k] || bos()); for (const x in r) t[x] += r[x]; };
  for (const { a, i, r } of sonuc) {
    const F = JSON.parse(readFileSync(join(kls, a + '.json'))), p = F.planlar[i - 1], c = kosul[`${a}-${i}`], e = bos(); e.kagit = 1;
    if (!r.ok) { e.red = 1; if (ayrinti) console.log(a, i, c.kalem, '|', c.tarayici, 'OKUNAMADI', r.error); }
    else {
      p.items.forEach((it, q) => {
        const x = r.answers[q], s = F.tur === 'yoklama' && it.kind === 'cift' && x.st === 'supheli' ? 'dogru' : H.judge(it, x); e.n++; e[s]++; if (it.kind === 'bos') { e.bosN++; if (s === 'kuyruk') e.bosK++; }
        if (neden && s !== 'dogru') { const k = `${s} | ${it.kind} | ${x.st} ${x.why || ''}`; NE[k] = NE[k] || {}; NE[k][a] = (NE[k][a] || 0) + 1; }
        if (ayrinti && s === 'hata') console.log(a, i, c.kalem, '|', c.tarayici, c.fotokopi ? '| foto' : '', '| s', q + 1, it.kind, 'beklenen', it.pick, it.alt, 'okunan', x.pick, x.st, x.sc.join(' '));
      });
      if (p.noPos.length && r.no !== p.no) { if (/\?/.test(r.no) || !r.no) e.noK++; else { e.noHata++; if (ayrinti) console.log(a, i, c.kalem, '|', c.tarayici, 'NO', p.no, r.no); } }
      if (p.bkPos && r.booklet !== p.booklet && r.booklet && r.booklet !== '?') e.bkHata++;
    }
    ek('0 ' + a, e); ek('1 ' + c.kalem, e); ek('2 ' + c.tarayici, e);
  }
  if (neden) for (const k of Object.keys(NE).sort()) console.log(k.padEnd(40), Object.values(NE[k]).reduce((p, q) => p + q, 0), JSON.stringify(NE[k]));
  const y = (a, b) => (b ? (100 * a / b).toFixed(1) + '%' : '-');
  console.log('koşul'.padEnd(26), 'kâğıt  red  doğru  kontrol  boş→kontrol  sessiz hata   no hata/kontrol  kitapçık hata');
  for (const k of Object.keys(T).sort()) { const t = T[k]; console.log(k.slice(2).padEnd(26), String(t.kagit).padEnd(6), String(t.red).padEnd(3), y(t.dogru, t.n).padStart(6), y(t.kuyruk, t.n).padStart(7), y(t.bosK, t.bosN).padStart(10), `${t.hata} (${y(t.hata, t.n)})`.padStart(14), `${t.noHata}/${t.noK}`.padStart(12), String(t.bkHata).padStart(10)); }
}

if (!isMainThread) {
  const { kls, isler } = workerData, F = {}, out = [];
  for (const [a, i] of isler) { F[a] = F[a] || JSON.parse(readFileSync(join(kls, a + '.json'))); const r = await okuBir(kls, a, i, F[a]); out.push({ a, i, r: { ok: r.ok, error: r.error, answers: r.answers, no: r.no, booklet: r.booklet } }); }
  parentPort.postMessage(out);
} else {
  const [is, kls, ...arg] = process.argv.slice(2);
  if (is === 'plan') await plan(kls, +arg[0] || 20, +arg[1] || 1); else await oku(kls, arg);
}
