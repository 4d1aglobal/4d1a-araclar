// Analiz sekmesi → gelişim grafikleri: öğrencinin toplam ve ders netleri, şubelerin sınavdan sınava ortalaması.
// Çizim ve hesap bu bilgisayarda yapılır. Panel sonuçları verir; bu dosya kendisi veri okumaz.
import { studentTrend, studentSummary, classTrend, lessonsOf, sameType, lastChange, axis } from './gelisim.js';

const NS = 'http://www.w3.org/2000/svg';
const f2 = (x) => (x == null ? '–' : Number(x).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const signed = (x) => (x == null ? '–' : Math.abs(x) < 0.005 ? '0,00' : (x > 0 ? '+' : '−') + f2(Math.abs(x)));
const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
const sv = (tag, at, txt) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (txt != null) e.textContent = txt; return e; };
const day = (ex, o) => (ex.tarih ? new Date(ex.tarih).toLocaleDateString('tr-TR', o) : '');
const shortDay = (ex, i) => day(ex, { day: 'numeric', month: 'short' }) || `${i + 1}. sınav`;
const subeAd = (s) => s || '(şubesiz)';

/**
 * Çizgi grafik. series: [{ ad, v, cls, dots, ipucu: (i) => metin }] (cls çizgi biçimini belirler; ipucu yoksa kutuda yazmaz).
 * Ekran genişliğine göre yeniden çizilir (yazılar telefonda küçülmez). Fare, dokunma ve ok tuşlarıyla her sınavın değerleri okunur.
 */
function lineChart({ exams, series, height = 220, hi = null, label, notes = [], small = false }) {
  const host = el('div', null, 'gl-chart'), tip = el('div', null, 'gl-tip'); tip.hidden = true;
  const ax = axis(series.flatMap((s) => s.v), hi), n = exams.length;
  const svg = sv('svg', { role: 'img', tabindex: '0', 'aria-label': label });
  host.append(svg, tip);
  let W = 0, x = () => 0, cur = -1, hair = null;
  const L = 34, R = small ? 12 : 48, T = 14, B = 24, y = (v) => T + (1 - (v - ax.lo) / (ax.hi - ax.lo)) * (height - T - B);
  function draw(w) {
    W = w; svg.textContent = ''; svg.setAttribute('viewBox', `0 0 ${W} ${height}`); svg.setAttribute('width', W); svg.setAttribute('height', height);
    const step = n > 1 ? (W - L - R) / (n - 1) : 0; x = (i) => (n > 1 ? L + i * step : (L + W - R) / 2);
    for (const t of ax.ticks) { svg.append(sv('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), class: t === 0 ? 'gl-base' : 'gl-grid' }), sv('text', { x: L - 6, y: y(t) + 4, 'text-anchor': 'end' }, t.toLocaleString('tr-TR'))); }
    const every = Math.max(1, Math.ceil(52 / (step || 52)));
    exams.forEach((ex, i) => { if ((n - 1 - i) % every === 0) svg.append(sv('text', { x: x(i), y: height - 6, 'text-anchor': i === 0 && n > 1 ? 'start' : i === n - 1 && small && n > 1 ? 'end' : 'middle' }, shortDay(ex, i))); });
    hair = sv('line', { y1: T, y2: height - B, class: 'gl-hair', visibility: 'hidden' }); svg.append(hair);
    for (const s of series) {
      // girilmeyen sınavda çizgi kesilir; araya düz çizgi çekilmez
      let run = [];
      const flush = () => { if (run.length > 1) svg.append(sv('polyline', { points: run.map((i) => `${x(i)},${y(s.v[i])}`).join(' '), class: `gl-line ${s.cls}` })); else if (run.length && !s.dots) svg.append(sv('circle', { cx: x(run[0]), cy: y(s.v[run[0]]), r: 3, class: `gl-dot ${s.cls}` })); run = []; };
      s.v.forEach((v, i) => { if (v == null) flush(); else run.push(i); }); flush();
      if (s.dots) s.v.forEach((v, i) => { if (v != null && (n <= 24 || i === n - 1)) svg.append(sv('circle', { cx: x(i), cy: y(v), r: small ? 4 : 5, class: `gl-dot ${s.cls}` })); });
      const last = s.v.length - 1; // yalnızca öne çıkan çizginin son değeri yazılır
      if (s.dots && !small && s.v[last] != null) svg.append(sv('text', { x: x(last) + 9, y: y(s.v[last]) + 4, class: 'gl-end' }, f2(s.v[last])));
    }
    if (!small) notes.forEach((t, i) => { if (t && step >= 44) svg.append(sv('text', { x: x(i), y: height - B - 6, 'text-anchor': 'middle', class: 'gl-note' }, t)); });
    if (cur >= 0) show(cur);
  }
  function show(i) {
    cur = i; tip.textContent = ''; tip.hidden = false;
    hair.setAttribute('x1', x(i)); hair.setAttribute('x2', x(i)); hair.setAttribute('visibility', 'visible');
    tip.append(el('strong', exams[i].ad || 'Sınav'), el('span', day(exams[i]), 'gl-tip-d'));
    for (const s of series) { const t = s.ipucu && s.ipucu(i); if (!t) continue; const p = el('div'); p.append(el('i', null, `gl-key ${s.cls}`), el('b', t), document.createTextNode(` ${s.ad}`)); tip.append(p); }
    if (notes[i]) tip.append(el('div', notes[i]));
    const tw = tip.offsetWidth; let left = x(i) + 12; if (left + tw > W) left = x(i) - 12 - tw;
    tip.style.left = `${Math.max(0, Math.min(left, W - tw))}px`;
  }
  const hide = () => { cur = -1; tip.hidden = true; if (hair) hair.setAttribute('visibility', 'hidden'); };
  const near = (e) => { const px = e.clientX - svg.getBoundingClientRect().left; let best = 0; for (let i = 1; i < n; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i; show(best); };
  svg.addEventListener('pointermove', near); svg.addEventListener('pointerdown', near);
  svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
  svg.addEventListener('focus', () => { if (cur < 0) show(n - 1); }); svg.addEventListener('blur', hide);
  svg.addEventListener('keydown', (e) => {
    const k = { ArrowLeft: cur - 1, ArrowRight: cur + 1, Home: 0, End: n - 1 }[e.key];
    if (e.key === 'Escape') hide(); else if (k != null) { e.preventDefault(); show(Math.max(0, Math.min(n - 1, k))); }
  });
  draw(small ? 260 : 680);
  new ResizeObserver(() => { const w = Math.round(host.clientWidth); if (w && w !== W) draw(w); }).observe(host);
  return host;
}
function legend(items) {
  const p = el('p', null, 'gl-legend');
  for (const [ad, cls] of items) { const s = el('span'); s.append(el('i', null, `gl-key ${cls}`), document.createTextNode(ad)); p.append(s); }
  return p;
}
function table(head, rows) {
  const t = el('table', null, 'kp-table'), hr = t.createTHead().insertRow(), tb = t.createTBody();
  head.forEach((c, i) => { const th = el('th', c.t ?? c, i ? 'n' : ''); if (c.title) th.title = c.title; hr.append(th); });
  for (const r of rows) { const tr = tb.insertRow(); if (r.bold) tr.style.fontWeight = '600'; r.cells.forEach((c, i) => tr.append(el('td', c.t ?? c, `${i ? 'n' : ''}${c.low ? ' kp-low' : ''}`))); }
  const w = el('div', null, 'kp-tablewrap'); w.append(t); return w;
}
const headOf = (exams) => exams.map((ex, i) => ({ t: shortDay(ex, i), title: `${ex.ad || ''}${ex.tarih ? ` (${day(ex)})` : ''}` }));
const change = (d) => ({ t: signed(d), low: d != null && d <= -0.005 });

/** Öğrencinin grafikleri. st: { no, ad, sinif }, series: [{ exam, rows }], tip: karşılaştırılacak sınav türü (examType). */
export function studentCharts(st, series, tip) {
  const box = el('div', null, 'gl-student'), { noktalar, dersler } = studentTrend(st, series, tip); if (!noktalar.length) return box;
  const exams = noktalar.map((p) => p.exam), ad = st.ad || st.no, sube = st.sinif ? `${st.sinif} ortalaması` : '', sum = studentSummary(noktalar);
  const parts = [`Son girdiği sınavda ${f2(sum.son.net)} net${sum.subeFark == null ? '' : Math.abs(sum.subeFark) < 0.005 ? ', şube ortalamasında' : `, şube ortalamasının ${f2(Math.abs(sum.subeFark))} ${sum.subeFark > 0 ? 'üstünde' : 'altında'}`}.`];
  if (sum.degisim != null) parts.push(`İlk sınavından bu yana ${signed(sum.degisim)} net${sum.kurumDegisim == null ? '' : `; aynı iki sınav arasında kurum ortalaması ${signed(sum.kurumDegisim)} net değişti`}.`);
  else parts.push('Gidişi görmek için aynı türden en az iki sınav gerekir.');
  box.append(el('p', parts.join(' '), 'gl-sum'));
  const notes = noktalar.map((p) => (p.durum === 'ok' ? '' : p.durum === 'girmedi' ? 'girmedi' : 'puanlanamadı'));
  const lines = [{ ad: 'kurum ortalaması', v: noktalar.map((p) => p.kurum), cls: 'is-kurum', ipucu: (i) => f2(noktalar[i].kurum) }];
  if (sube) lines.push({ ad: sube, v: noktalar.map((p) => p.sube), cls: 'is-sube', ipucu: (i) => f2(noktalar[i].sube) });
  lines.push({ ad, v: noktalar.map((p) => p.net), cls: 'is-ana', dots: true, ipucu: (i) => (noktalar[i].net == null ? '' : f2(noktalar[i].net)) });
  box.append(legend([[ad, 'is-ana'], ...(sube ? [[sube, 'is-sube']] : []), ['Kurum ortalaması', 'is-kurum']]));
  box.append(lineChart({ exams, series: lines, notes, label: `Toplam net gelişimi, ${ad}: ${noktalar.map((p, i) => `${p.exam.ad} ${p.net == null ? notes[i] : f2(p.net)}`).join(', ')}` }));
  if (sum.n < 2 || !dersler.length) return box; // tek sınavda ders gidişi olmaz
  box.append(el('h3', 'Derslere göre net', 'kp-h3'));
  const grid = el('div', null, 'gl-cards');
  for (const d of dersler) {
    const card = el('div', null, 'gl-card'), i = d.net.findLastIndex((v) => v != null), h = el('p', null, 'gl-card-h'), dv = lastChange(d.net);
    h.append(el('strong', d.ad), el('span', `${f2(d.net[i])} / ${d.soru} net${dv == null ? '' : ` (${signed(dv)})`}`));
    card.append(h, lineChart({ exams, small: true, height: 130, hi: d.soru, notes, label: `${d.ad} neti: ${exams.map((ex, k) => `${ex.ad} ${f2(d.net[k])}`).join(', ')}`,
      series: [...(sube ? [{ ad: sube, v: d.sube, cls: 'is-sube', ipucu: (k) => (d.sube[k] == null ? '' : f2(d.sube[k])) }] : []), { ad, v: d.net, cls: 'is-ana', dots: true, ipucu: (k) => (d.net[k] == null ? '' : f2(d.net[k])) }] }));
    grid.append(card);
  }
  const more = el('details', null, 'gl-more'); more.append(el('summary', 'Ders netleri tablosu'), table(['Ders', ...headOf(exams), 'Son fark'], dersler.map((d) => ({ cells: [`${d.ad} (${d.soru} soru)`, ...d.net.map(f2), change(lastChange(d.net))] }))));
  box.append(grid, more);
  return box;
}

/* ---------- şubelerin gidişi ---------- */
let root = null, turn = 0, state = { series: [], tip: '' };
function mount() {
  root = el('section', null, 'kp-puanli gl-sube'); root.id = 'an-gelisim'; root.setAttribute('aria-labelledby', 'gl-h');
  const h = el('h2', 'Şubelerin gelişimi', 'kp-h'); h.id = 'gl-h';
  const bar = el('div', null, 'kp-bar'), field = (id, ad) => { const f = el('div', null, 'ba-field'), l = el('label', ad), s = el('select'); l.htmlFor = s.id = id; f.append(l, s); bar.append(f); s.addEventListener('change', renderClasses); return s; };
  field('gl-sinif', 'Öne çıkan şube'); field('gl-ders', 'Ders');
  const body = el('div'); body.id = 'gl-body';
  root.append(h, bar, body);
  document.getElementById('an-avg-rows').closest('.kp-tablewrap').after(root);
}
/** Şubelerin gelişim bölümünü yeniler. exams: aynı türdeki sınavlar, rowsOf(exam): o sınavın değerlendirilmiş sonuçları. */
export async function showClassTrend(tip, exams, rowsOf) {
  if (!root) mount();
  const tur = ++turn, series = [];
  for (const exam of exams) series.push({ exam, rows: await rowsOf(exam) });
  if (tur !== turn) return; // bu arada başka sınav seçildi
  state = { series, tip };
  const list = sameType(series, tip); root.hidden = !list.length; if (!list.length) return;
  const fill = (id, opts) => { const s = document.getElementById(id), keep = s.value; s.length = 0; for (const [v, t] of opts) s.add(new Option(t, v)); if (opts.some(([v]) => v === keep)) s.value = keep; };
  fill('gl-sinif', classTrend(series, tip).subeler.map((s) => [s.ad, subeAd(s.ad)]));
  fill('gl-ders', [['', 'Toplam net'], ...lessonsOf(list).map((d) => [JSON.stringify(d), `${d.ad} (${d.soru} soru)`])]);
  renderClasses();
}
function renderClasses() {
  const body = document.getElementById('gl-body'), dv = document.getElementById('gl-ders').value, sec = document.getElementById('gl-sinif').value;
  body.textContent = '';
  const t = classTrend(state.series, state.tip, dv ? JSON.parse(dv) : null);
  if (t.sinavlar.length < 2) { body.append(el('p', 'Şubelerin gidişini görmek için aynı türden, sonucu olan en az iki sınav gerekir.', 'kp-muted')); return; }
  const ana = t.subeler.find((s) => s.ad === sec), rest = t.subeler.filter((s) => s !== ana), say = (s, i) => (s.v[i] == null ? '' : `${f2(s.v[i])} (${s.n[i]} öğrenci)`);
  const lines = [...rest.map((s) => ({ ad: subeAd(s.ad), v: s.v, cls: 'is-diger' })), { ad: 'kurum ortalaması', v: t.kurum.v, cls: 'is-kurum', ipucu: (i) => say(t.kurum, i) }];
  if (ana) lines.push({ ad: subeAd(ana.ad), v: ana.v, cls: 'is-ana', dots: true, ipucu: (i) => say(ana, i) });
  body.append(legend([...(ana ? [[subeAd(ana.ad), 'is-ana']] : []), ['Kurum ortalaması', 'is-kurum'], ...(rest.length ? [['Öteki şubeler', 'is-diger']] : [])]));
  body.append(lineChart({ exams: t.sinavlar, series: lines, notes: t.sinavlar.map((_, i) => (ana && ana.v[i] == null ? 'girmedi' : '')), label: `Ortalama net gelişimi${ana ? `, ${subeAd(ana.ad)}: ${t.sinavlar.map((ex, i) => `${ex.ad} ${f2(ana.v[i])}`).join(', ')}` : ''}` }));
  const row = (ad, s, bold) => ({ bold, cells: [ad, ...s.v.map(f2), change(lastChange(s.v)), String(s.n.findLast((x) => x) || 0)] });
  body.append(table(['Şube', ...headOf(t.sinavlar), 'Son fark', 'Son sınavda öğrenci'], [...t.subeler.map((s) => row(subeAd(s.ad), s, s === ana)), row('Kurum geneli', t.kurum, false)]));
  body.append(el('p', 'Yalnızca seçili sınavla aynı türdeki sınavlar karşılaştırılır. Öğrenciler bugünkü şubelerinde sayılır; sınava girenler ve sınavın zorluğu değiştikçe ortalama da değişir, bu yüzden şubeyi kurum ortalamasıyla birlikte okuyun.', 'kp-muted'));
}
