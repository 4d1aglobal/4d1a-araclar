// Kitapçık hazırlayıcı: soru PDF'inin metin katmanından soruları ve şıkları bulur, A–D kitapçıkları için
// soru/şık sırasını karıştırır ve her kitapçığın cevap anahtarını üretir. Saf hesap; DOM'a ve ağa dokunmaz.
// Koordinatlar PDF birimi (pt), sayfanın sol üstünden aşağı doğru ölçülür.

const LET = 'ABCDE';
const Q_RE = /^(\d{1,3})\s*[.)]/;
const C_RE = /^([A-E])\s*[).]/;
const GROUP_RE = /(\d{1,3})\s*\.?\s*(?:-|–|ve)\s*(\d{1,3})\s*\.?\s*sorular/i;
// sırası anlam taşıyan şıklar: "hepsi/hiçbiri", İngilizce karşılıkları, öncüllü sorulardaki "Yalnız I – I ve II" dizisi,
// "belirlenemez" türü son şıklar. Böyle bir şıkkı olan sorunun şıkları karıştırılmaz.
const KEEP_RE = /h[iİ]çb[iİ]r[iİ]|heps[iİ]|tümü|h[iİ]çb[iİ]r|all of the above|none of the above|both [a-e] and [a-e]|neither|belirlenemez|bulunamaz|hesaplanamaz|yaln[ıiIİ]z\s+(I{1,3}|IV)\b|\bI{1,3}\s+ve\s+I{1,3}\b|\bI\s*,\s*II\s+ve\s+III\b/i;
// test başı ve kapak açıklamalarındaki numaralı maddeler ("1. Bu testte 40 soru vardır.") soru sayılmaz
const INSTR_RE = /^\d{1,2}\s*[.)]\s*(bu (test|kitapçık|bölüm|sınav)|cevap(larınızı|lamaya| kâğıd)|kitapçığın|sınav(ın)? (süresi|puanlan)|her sorunun|.{0,40}(soru (vardır|bulunmaktadır)|işaretleyiniz\.?$))/i;

/**
 * pdf.js metin öğelerini satırlara toplar. items: [{ str, x, y (taban çizgisi, yukarıdan), w, size }].
 * Aynı yükseklikteki iki sütunun satırları, aradaki büyük boşluktan ayrılır.
 * Döner: [{ x0, x1, y, top, bottom, size, text, chars:[[x0,x1]] }]
 */
export function linesOf(items, gutter = null) {
  const it = items.filter((i) => i.str && i.str.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
  const rows = [];
  for (const i of it) {
    const r = rows.find((l) => Math.abs(l.y - i.y) < Math.max(2, Math.min(l.size, i.size) * 0.45));
    if (r) { r.items.push(i); r.size = Math.max(r.size, i.size); } else rows.push({ y: i.y, size: i.size, items: [i] });
  }
  const out = [];
  for (const r of rows) {
    r.items.sort((a, b) => a.x - b.x);
    let cur = null;
    for (const i of r.items) {
      // iki sütunun aynı yükseklikteki satırları: büyük boşluk ya da sütun arası çizgisini geçen öğe yeni satır başlatır
      if (cur && (i.x - cur.x1 > Math.max(18, cur.size * 2.5) || (gutter != null && cur.x0 < gutter && i.x >= gutter))) { out.push(cur); cur = null; }
      if (!cur) cur = { x0: i.x, x1: i.x, y: r.y, size: i.size, text: '', chars: [] };
      if (cur.text && i.x - cur.x1 > i.size * 0.18) { cur.text += ' '; cur.chars.push([cur.x1, i.x]); }
      const n = i.str.length, cw = n ? i.w / n : 0;
      for (let k = 0; k < n; k++) cur.chars.push([i.x + k * cw, i.x + (k + 1) * cw]);
      cur.text += i.str; cur.x1 = Math.max(cur.x1, i.x + i.w); cur.size = Math.max(cur.size, i.size);
    }
    if (cur) out.push(cur);
  }
  for (const l of out) {
    const lead = l.text.length - l.text.trimStart().length;
    l.text = l.text.trim(); l.chars = l.chars.slice(lead, lead + l.text.length);
    l.top = l.y - l.size * 0.88; l.bottom = l.y + l.size * 0.28;
  }
  return out.sort((a, b) => a.top - b.top || a.x0 - b.x0);
}

/** Satırın başındaki "12." ya da "C)" işaretinin kutusu (maskelemek için). */
function prefixBox(l, re) {
  const m = re.exec(l.text); if (!m) return null;
  const n = m[0].length, a = l.chars[0], b = l.chars[n - 1] || a;
  return { x0: a[0] - 0.5, x1: b[1] + 0.8, top: l.top - 0.5, bottom: l.bottom + 0.5, size: l.size };
}

const norm = (t) => t.replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().toLocaleLowerCase('tr-TR');
const isHeading = (t) => { const L = t.replace(/[^A-Za-zÇĞİÖŞÜçğıöşü]/g, ''); return L.length >= 3 && L === L.toLocaleUpperCase('tr-TR'); };

/**
 * Soru kitapçığını çözümler. pages: [{ w, h, items }]. choices: şık sayısı (4 ya da 5).
 * Döner: { questions, cols, colsX, pages:[{w,h,top,bottom}], groups:[[a,b]], warnings }
 *   question: { no, parts:[{ page, col, top, bottom }], num (numara kutusu), choices: null | { stemBottom, cells:[{ top, bottom, box, text }] }, keep }
 */
/**
 * İki sütunlu dizgide sütun arası (sayfa sayfa): sayfanın ortasında (genişliğin %38–62'si) neredeyse hiçbir metin öğesinin
 * üzerinden geçmediği dikey çizgi. Bulunamazsa null (tek sütun ya da öğeler sütun aşıyor).
 */
export function gutterOf(pages) {
  const W = pages[0] ? pages[0].w : 595, a = Math.floor(W * 0.38), b = Math.ceil(W * 0.62), cover = new Int32Array(b - a + 1);
  let n = 0, left = 0, right = 0;
  for (const p of pages) for (const i of p.items) {
    if (!i.str || !i.str.trim()) continue; n++;
    const x0 = Math.max(a, Math.floor(i.x)), x1 = Math.min(b, Math.ceil(i.x + i.w));
    for (let x = x0; x <= x1; x++) cover[x - a]++;
    if (i.x + i.w < W * 0.5) left++; else if (i.x > W * 0.5) right++;
  }
  if (!n || left < 10 || right < 10) return null;
  // en az örtülen x'lerden oluşan aralıklar içinde sayfa ortasına en yakın olanın ortası (sağ sütunda soru numarası ile
  // girintili metin arasındaki boşluk da örtülmez; asıl sütun arası ortaya daha yakındır)
  const minV = Math.min(...cover); if (minV > Math.max(2, n * 0.03)) return null;
  let best = null;
  for (let k = 0; k < cover.length; k++) {
    if (cover[k] !== minV || (k && cover[k - 1] === minV)) continue;
    let e = k; while (e + 1 < cover.length && cover[e + 1] === minV) e++;
    const mid = a + (k + e) / 2;
    if (best == null || Math.abs(mid - W / 2) < Math.abs(best - W / 2)) best = mid;
  }
  return best;
}

export function analyze(pages, choices = 5) {
  const P = pages.map((p) => ({ w: p.w, h: p.h, lines: linesOf(p.items, gutterOf([p])) }));
  const warnings = [];
  // üst/alt bilgi: sayfaların yarısından çoğunda yinelenen ya da yalnızca sayfa numarası olan kenar satırları
  const freq = new Map(), multi = new Set();
  P.forEach((p) => { const seen = new Set(); for (const l of p.lines) { const k = norm(l.text); if (seen.has(k)) multi.add(k); else { seen.add(k); freq.set(k, (freq.get(k) || 0) + 1); } } });
  P.forEach((p) => {
    p.top = 0; p.bottom = p.h;
    for (const l of p.lines) {
      const edgeTop = l.bottom < p.h * 0.12, edgeBot = l.top > p.h * 0.85;
      if (!edgeTop && !edgeBot) continue;
      const k = norm(l.text), rep = P.length > 1 && !multi.has(k) && !Q_RE.test(l.text) && !C_RE.test(l.text) && freq.get(k) >= (P.length < 6 ? Math.max(2, P.length / 2) : Math.max(3, P.length / 4)), num = /^[-–\s]*\d{1,3}[-–\s]*$/.test(l.text);
      if (!rep && !num) continue;
      l.edge = true;
      if (edgeTop) p.top = Math.max(p.top, l.bottom + 2); else p.bottom = Math.min(p.bottom, l.top - 2);
    }
    if (p.bottom === p.h) p.bottom = p.h - 18;
  });
  // yinelenmeyen ama gövdeden küçük puntolu üst bilgi ("TYT-TG/Türkçe"): sayfanın üst %12'sinde, ilk sorudan önce
  const sizes = P.flatMap((p) => p.lines.map((l) => l.size)).sort((x, y) => x - y), body = sizes[Math.floor(sizes.length / 2)] || 10;
  P.forEach((p) => {
    for (const l of p.lines) {
      if (l.edge || l.bottom >= p.h * 0.12 || l.size >= body * 0.92 || Q_RE.test(l.text) || C_RE.test(l.text)) continue;
      l.edge = true; p.top = Math.max(p.top, l.bottom + 2);
    }
  });
  // sütunlar: numaralı satırların x kümelerine göre
  // "1. DENEME" gibi kısa büyük harfli başlıklar da soru değildir
  const isQ = (l) => Q_RE.test(l.text) && !INSTR_RE.test(l.text) && !(l.text.length < 30 && isHeading(l.text));
  const cand = []; P.forEach((p, pi) => p.lines.forEach((l) => { if (!l.edge && isQ(l)) cand.push({ pi, l }); }));
  const W = P[0] ? P[0].w : 595;
  const right = cand.filter((c) => c.l.x0 > W * 0.42), left = cand.filter((c) => c.l.x0 < W * 0.35);
  const two = right.length >= 2 && left.length >= 2;
  const minX = (arr) => Math.min(...arr.map((c) => c.l.x0));
  let colsX;
  if (two) {
    const l1 = minX(right) - 4, l0 = minX(left) - 4, r1 = Math.min(W - 4, Math.max(W - l0, ...P.flatMap((p) => p.lines.filter((l) => l.x0 >= l1).map((l) => l.x1 + 4))));
    // sol sütunun sağ sınırı: sol sütun satırlarının en sağı (sütun arasındaki ayırıcı çizgi kutuya girmesin)
    const r0 = Math.max(...P.flatMap((p) => p.lines.filter((l) => !l.edge && l.x0 < l1 - 2 && l.x1 < l1).map((l) => l.x1 + 4)), l0 + 40);
    colsX = [[l0, Math.min(l1 - 8, r0)], [l1, r1]];
  } else {
    const l0 = cand.length ? minX(cand) - 4 : 30;
    colsX = [[l0, Math.min(W - 4, Math.max(W - l0, ...P.flatMap((p) => p.lines.map((l) => l.x1 + 4))))]];
  }
  const colOf = (l) => (colsX.length === 2 && l.x0 >= colsX[1][0] - 2 ? 1 : 0);
  // okuma sırası: sayfa → sütun → yukarıdan aşağı
  const seq = [];
  P.forEach((p, pi) => { for (let c = 0; c < colsX.length; c++) for (const l of p.lines) if (!l.edge && colOf(l) === c && l.top >= p.top - 1 && l.bottom <= p.bottom + 1) seq.push({ pi, c, l }); });
  // soru başları: sol kenara yakın, sırayla artan numara. Kitapçıkların çoğunda numaralama her testte 1'den
  // yeniden başlar (TYT: Türkçe 1–40, Sosyal 1–25 …); o zaman soru no'su bütün kitapçıkta sıra (1, 2, … 125),
  // local testteki numarası, tests her testin [ilk, son] aralığıdır.
  const starts = [], tests = [], eksik = []; let expect = cand.some((c) => +Q_RE.exec(c.l.text)[1] === 1) ? 1 : null, base = 0;
  for (const s of seq) {
    if (!isQ(s.l)) continue;
    if (s.l.x0 > colsX[s.c][0] + 4 + s.l.size * 2.2) continue;
    const local = +Q_RE.exec(s.l.text)[1];
    if (expect != null && local !== expect) {
      // bir numaranın metni PDF'te bozuk olabilir (ör. "17." görüntü olarak dizilmiş): en çok 3 numara atlanmışsa
      // ve sonraki iki numara da sırayla geliyorsa eşzamanlanır; atlanan numara "bulunamadı" diye bildirilir
      const ileri = local > expect && local - expect <= 3 && starts.length
        && seq.some((t) => t !== s && isQ(t.l) && +Q_RE.exec(t.l.text)[1] === local + 1);
      if (ileri) { for (let k = expect; k < local; k++) eksik.push(base + k); }
      else if (!(local === 1 && expect > 5)) continue;
      else base = starts[starts.length - 1].no;
    }
    if (local === 1 || !tests.length) tests.push([base + 1, base + 1]);
    starts.push({ ...s, no: base + local, local, test: tests.length - 1 }); expect = local + 1;
    tests[tests.length - 1][1] = base + local;
  }
  if (!starts.length) return { questions: [], cols: colsX.length, colsX, pages: P.map(pick), groups: [], warnings: ['PDF\'te numaralı soru bulunamadı. Soru kitapçığı metin içeren bir PDF olmalı (taranmış görüntü değil).'] };
  // birbirine bağlı sorular: "12 ve 13. soruları … göre" satırları
  const intros = [];
  for (const s of seq) { const g = GROUP_RE.exec(s.l.text); if (g && +g[2] > +g[1] && +g[2] - +g[1] <= 6) intros.push({ ...s, a: +g[1], b: +g[2] }); }
  const groups = [], intro = new Map();
  const before = (x, y) => x.pi < y.pi || (x.pi === y.pi && (x.c < y.c || (x.c === y.c && x.l.top < y.l.top)));
  const topOf = new Map(starts.map((s) => [s.no, s.l.top - 2]));
  for (const g0 of intros) {
    // giriş satırındaki numaralar, satırdan sonra gelen ilk sorunun testine göredir
    const nxt = starts.find((s) => before(g0, s)), off = nxt ? nxt.no - nxt.local : 0, g = { ...g0, a: g0.a + off, b: g0.b + off };
    const sa = starts.find((s) => s.no === g.a), sb = starts.find((s) => s.no === g.b), prev = starts.find((s) => s.no === g.a - 1);
    if (!sa || !sb || sa.test !== sb.test) continue;
    groups.push([g.a, g.b]);
    if (sa.pi === g.pi && sa.c === g.c && before(g, sa) && (!prev || before(prev, g))) {
      // giriş satırı çoğu kez çerçeve içindedir: çerçevenin üst çizgisi de girsin (önceki satıra değmeden 9 pt'ye kadar yukarı)
      const above = seq.filter((x) => x.pi === g.pi && x.c === g.c && x.l.bottom <= g.l.top).reduce((t, x) => Math.max(t, x.l.bottom), P[g.pi].top);
      topOf.set(g.a, Math.max(above + 1, g.l.top - 9));
      // giriş satırındaki "30 - 31." numaraları: karıştırılmış kitapçıkta yeni numaralarla yazılmak üzere kutusu
      const m = GROUP_RE.exec(g.l.text), raw = m[0].slice(0, m[0].search(/sorular/i)).trimEnd(), i0 = m.index, i1 = i0 + raw.length - 1;
      const c0 = g.l.chars[i0], c1 = g.l.chars[i1] || c0;
      if (c0) intro.set(g.a, { box: { x0: c0[0] - 0.5, x1: c1[1] + 0.8, top: g.l.top - 0.5, bottom: g.l.bottom + 0.5, size: g.l.size }, span: g.b - g.a, ve: /ve/i.test(raw), dot: raw.endsWith('.') });
    }
  }
  // her sorunun parçaları: başından bir sonrakinin başına kadar; sütun/sayfa geçişlerinde devam parçası
  const regions = [];
  const colTop = (pi) => P[pi].top, colBot = (pi) => P[pi].bottom;
  const slots = []; P.forEach((_, pi) => { for (let c = 0; c < colsX.length; c++) slots.push({ pi, c }); });
  starts.forEach((s, i) => {
    const nx = starts[i + 1], parts = [];
    const top = topOf.get(s.no);
    let si = slots.findIndex((x) => x.pi === s.pi && x.c === s.c), curTop = top;
    for (;;) {
      const sl = slots[si], endHere = nx && nx.pi === sl.pi && nx.c === sl.c;
      const bot = endHere ? topOf.get(nx.no) - 1 : colBot(sl.pi);
      if (bot - curTop > 4) parts.push({ page: sl.pi, col: sl.c, top: curTop, bottom: bot });
      if (endHere || si + 1 >= slots.length) break;
      // sonraki soru yeni testin ilki ise bu soru sonraki sütuna taşmaz (araya test başlığı ve açıklaması girer)
      if (nx && nx.local === 1) break;
      // devam parçası: sonraki sütunun başında, başlık sayılmayan satır var mı?
      const ns = slots[++si], nxHere = nx && nx.pi === ns.pi && nx.c === ns.c;
      const lim = nxHere ? topOf.get(nx.no) - 1 : colBot(ns.pi);
      const body = seq.filter((x) => x.pi === ns.pi && x.c === ns.c && x.l.top >= colTop(ns.pi) - 1 && x.l.bottom <= lim);
      if (!body.length || body.every((x) => isHeading(x.l.text) || INSTR_RE.test(x.l.text))) break;
      curTop = Math.min(...body.map((x) => x.l.top)) - 2;
      if (nxHere) { parts.push({ page: ns.pi, col: ns.c, top: curTop, bottom: lim }); break; }
    }
    regions.push({ s, parts });
  });
  const questions = regions.map(({ s, parts }) => {
    const q = { no: s.no, local: s.local, parts, num: prefixBox(s.l, Q_RE), intro: intro.get(s.no) || null, choices: null, keep: false };
    if (parts.length !== 1) return q;
    const p = parts[0];
    const inQ = seq.filter((x) => x.pi === p.page && x.c === p.col && x.l.top >= p.top - 0.5 && x.l.bottom <= p.bottom + 0.5);
    const marks = inQ.filter((x) => C_RE.test(x.l.text) && x.l.x0 < colsX[p.col][0] + x.l.size * 12);
    const letters = marks.map((x) => C_RE.exec(x.l.text)[1]).join('');
    if (letters !== LET.slice(0, choices)) return q;
    const ys = marks.map((x) => x.l.top);
    if (ys.some((y, k) => k && y - ys[k - 1] < marks[k].l.size * 0.9)) return q; // aynı satırda birden çok şık: karıştırılmaz
    const cells = marks.map((x, k) => ({ top: x.l.top - 1.5, bottom: k + 1 < marks.length ? marks[k + 1].l.top - 1.5 : p.bottom, box: prefixBox(x.l, C_RE), text: x.l.text }));
    // her şıktaki metin satırlarının toplam yüksekliği: mürekkep bundan çok fazlaysa şıkta görsel vardır (arayüz bakar)
    for (const cell of cells) cell.textH = inQ.filter((x) => x.l.top >= cell.top - 0.5 && x.l.bottom <= cell.bottom + 0.5).reduce((t, x) => t + (x.l.bottom - x.l.top), 0);
    // şık metinleri (çok satırlı şıklar dahil) "hiçbiri/hepsi" içeriyorsa sıra korunur
    q.keep = inQ.some((x) => x.l.top >= cells[0].top && KEEP_RE.test(x.l.text.normalize('NFC'))); // birleşik noktalı İ (I + U+0307) de yakalansın
    if (q.keep) q.keepWhy = 'sıralı şık';
    // yalnızca sayıdan oluşan ve artan (ya da azalan) şıklar: sıra öğrenciye ipucu ve okunma kolaylığıdır, korunur
    const sayi = cells.map((cell) => { const t = cell.text.replace(C_RE, '').trim().replace(',', '.'); return /^[-−]?\d+(\.\d+)?$/.test(t) ? +t.replace('−', '-') : NaN; });
    if (!q.keep && sayi.every((v) => !Number.isNaN(v)) && (sayi.every((v, k) => !k || v > sayi[k - 1]) || sayi.every((v, k) => !k || v < sayi[k - 1]))) { q.keep = true; q.keepWhy = 'sayı sırası'; }
    q.choices = { stemBottom: cells[0].top, cells };
    return q;
  });
  const nos = questions.map((q) => q.no);
  const qs = questions;
  questions.forEach((q, k) => { q.test = regions[k].s.test; });
  if (eksik.length) warnings.push(`Şu soruların numarası PDF metninde bulunamadı: ${eksik.join(', ')}. Bu sorular önceki sorunun içinde kalmış olabilir; kitapçık basılamaz. PDF'i yeniden kaydedin ya da numarayı metin olarak yazın.`);
  for (let k = 1; k < qs.length; k++) if (qs[k].no !== qs[k - 1].no + 1) warnings.push(`${tests.length > 1 ? `${qs[k - 1].test + 1}. testte ` : ''}${qs[k - 1].local}. sorudan sonra ${qs[k].local}. soru geliyor; aradaki sorular bulunamadı.`);
  return { questions, cols: colsX.length, colsX, pages: P.map(pick), groups, warnings, eksik, tests: tests.length > 1 ? tests : [] };
}
function pick(p) { return { w: p.w, h: p.h, top: p.top, bottom: p.bottom }; }

/**
 * Bir kutunun gerçek mürekkep sınırları (şekil ve çizimler dahil). gray: Uint8 gri tonlu sayfa, sc: pt → piksel ölçeği.
 * Kutunun altındaki ve üstündeki boşluğu kırpar; boşsa null döner.
 */
export function inkBounds(gray, gw, gh, sc, box, x0, x1, footRule = false) {
  const X0 = Math.max(0, Math.floor(x0 * sc)), X1 = Math.min(gw - 1, Math.ceil(x1 * sc));
  const Y0 = Math.max(0, Math.floor(box.top * sc)), Y1 = Math.min(gh - 1, Math.ceil(box.bottom * sc));
  const ink = (y) => { let n = 0; for (let x = X0; x <= X1; x++) if (gray[y * gw + x] < 200) { if (++n > 1) return true; } return false; };
  let a = Y0, b = Y1;
  while (a <= b && !ink(a)) a++;
  while (b >= a && !ink(b)) b--;
  if (a > b) return null;
  // footRule: kutu sütunun sonuna kadar uzanıyor. Oradaki ince, sütun boyu yatay çizgi alt bilgiyi ayıran çizgidir,
  // soruya ait değildir: üstündeki metinden boşlukla ayrılmışsa atılır.
  const wide = (y) => { let n = 0; for (let x = X0; x <= X1; x++) if (gray[y * gw + x] < 200) n++; return n > (X1 - X0 + 1) * 0.8; };
  const gap = Math.max(3, Math.round(3 * sc));
  for (let k = 0; footRule && k < 2; k++) {
    let e = b; while (e >= a && b - e < 4 && wide(e)) e--;
    if (e === b || b - e >= 4) break;
    let g = e; while (g >= a && !ink(g)) g--;
    if (e - g < gap || g < a) break;
    b = g;
  }
  return { top: Math.max(box.top, a / sc - 2), bottom: Math.min(box.bottom, (b + 1) / sc + 2) };
}

/** FNV-1a: kitapçık karıştırma tohumu (aynı sınav kodu → aynı kitapçıklar). */
export function seedOf(s) { let h = 0x811c9dc5; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193); } return h >>> 0; }
function rng(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function shuffle(a, R) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/**
 * Kitapçık planı. n: soru sayısı; groups: [[a,b]] (1'den, birlikte kalacak sorular); sections: [{from,to}];
 * canShuffle(q): şıkları karıştırılabilir mi (0'dan). A kitapçığı asıl sıradır.
 * Döner: { A:{ q:[asıl soru], c:[[asıl şık]] }, B:…, … } — q[i]: yeni i. sorunun asıl sırası, c[i][j]: yeni j. şıkkın asıl sırası.
 */
export function makePlan({ n, choices = 5, books = 2, seed = 1, groups = [], sections = [], shuffleQ = true, shuffleC = true, canShuffle = () => true }) {
  const id = (k) => Array.from({ length: k }, (_, i) => i);
  const plan = { A: { q: id(n), c: id(n).map(() => id(choices)) } };
  const ranges = sections.length ? sections.map((s) => [s.from - 1, s.to - 1]) : [[0, n - 1]];
  const covered = new Set(); ranges.forEach(([a, b]) => { for (let q = a; q <= b; q++) covered.add(q); });
  for (let q = 0; q < n; q++) if (!covered.has(q)) ranges.push([q, q]);
  ranges.sort((x, y) => x[0] - y[0]);
  for (const L of 'BCD'.slice(0, books - 1)) {
    const R = rng(seedOf(`${seed}|${L}`));
    let order;
    for (let tries = 0; tries < 6; tries++) {
      order = [];
      for (const [a, b] of ranges) {
        const units = []; let q = a;
        while (q <= b) {
          const g = groups.find(([x, y]) => x - 1 === q && y - 1 <= b);
          const len = g ? g[1] - g[0] + 1 : 1;
          units.push(id(len).map((k) => q + k)); q += len;
        }
        if (shuffleQ) shuffle(units, R);
        order.push(...units.flat());
      }
      const same = Object.values(plan).some((p) => p.q.every((v, i) => v === order[i]));
      if (!shuffleQ || !same || n < 3) break;
    }
    const c = order.map((q) => (shuffleC && canShuffle(q) ? shuffle(id(choices), R) : id(choices)));
    plan[L] = { q: order, c };
  }
  return plan;
}

/** A anahtarından kitapçığın anahtarı. İptal ("-") ve boş karakterler yerinde kalır. */
export function keyFor(p, keyA) {
  return p.q.map((q, i) => { const ch = keyA[q] || ' ', k = LET.indexOf(ch); return k < 0 ? ch : LET[p.c[i].indexOf(k)] || ch; }).join('');
}

/** Kitapçık kâğıdındaki cevapları A sırasına çevirir (soru ve kazanım analizi için). Planı olmayan kitapçıkta null. */
export function answersToA(sira, answers, n) {
  if (!sira) return null;
  const out = new Array(n).fill(' ');
  sira.q.forEach((q, i) => { const ch = answers[i] || ' ', j = LET.indexOf(ch); out[q] = j >= 0 && sira.c[i] ? LET[sira.c[i][j]] || ch : ch; });
  return out.join('');
}
