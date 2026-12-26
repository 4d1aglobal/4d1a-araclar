// Kurum paneli "Formlar" sekmesi: yayınevi formu şablonu düzenleyicisi.
// Boş formun taraması yüklenir; hizalama işaretleri ve alanlar tıklanarak (ya da klavyeyle) tanımlanır.
// Şablon ve resmi yalnızca bu bilgisayarda (IndexedDB) saklanır.
import * as DB from './db.js';
import { eachPage, readTemplateCanvas } from '../okuyucu.js';
import { makeCanvas } from '../form.js';
import { izBul } from '../zamanlama-okuyucu.js';
import { fieldCenters, fieldRadius, templateInfo, templateProblems, snapMark, snapBubble, grayFromRgba, templateSignature } from '../sablon-okuyucu.js';

const $ = (id) => document.getElementById(id);
const LET = 'ABCDE';
const COLORS = { isaret: '#1a56db', cevap: '#1f9d55', numara: '#7e3af2', kitapcik: '#d97706', ad: '#6b7280' };
const KIND = { cevap: 'Cevap alanı', numara: 'Öğrenci numarası', kitapcik: 'Kitapçık türü', ad: 'Ad soyad kutusu' };
const MAXW = 1400; // şablon resminin en büyük genişliği (piksel)

/**
 * Düzenleyiciyi kurar. ctx: { status(msg), fail(err), onChange() } — onChange şablon listesi değişince çağrılır.
 * Döner: { render(forms) } sekme listesini çizer.
 */
export function initForms(ctx) {
  let cur = null, img = null, gray = null, zoom = 1, fit = 1, mode = 'isaret', pts = [], cross = null, view = null, forms = [], dirty = false;

  /* ---------- liste ---------- */
  function render(list) {
    forms = list; const tb = $('fm-rows'); tb.textContent = '';
    for (const f of list) {
      const info = templateInfo(f), tr = document.createElement('tr');
      const parts = [f.izli ? `${f.izli.izler.length} zamanlama izi` : `${f.isaretler.length} işaret`, info.numara ? 'numara' : '', info.kitapcik ? 'kitapçık' : '', info.ad ? 'ad kutusu' : ''].filter(Boolean).join(', ');
      for (const v of [f.ad, info.n, info.choices, parts]) { const td = document.createElement('td'); td.textContent = v; if (typeof v === 'number') td.className = 'n'; tr.append(td); }
      const td = document.createElement('td');
      const ed = document.createElement('button'); ed.type = 'button'; ed.className = 'kp-link'; ed.textContent = 'Düzenle'; ed.addEventListener('click', () => open(f).catch(ctx.fail));
      const del = document.createElement('button'); del.type = 'button'; del.className = 'kp-link'; del.textContent = 'Sil';
      del.addEventListener('click', async () => {
        const used = (await DB.all('sinav')).filter((x) => x.formId === f.id);
        if (used.length) { ctx.fail(new Error(`"${f.ad}" formu ${used.map((x) => `"${x.ad}"`).join(', ')} sınavında kullanılıyor; önce sınavın formunu değiştirin.`)); return; }
        if (!del.dataset.sure) { del.dataset.sure = '1'; del.textContent = 'Silinsin mi? Evet'; del.classList.add('kp-danger'); setTimeout(() => { if (del.isConnected) { delete del.dataset.sure; del.textContent = 'Sil'; del.classList.remove('kp-danger'); } }, 5000); return; }
        await DB.del('form', f.id); ctx.status(`"${f.ad}" formu silindi.`); if (cur && cur.id === f.id) close(); await ctx.onChange();
      });
      td.append(ed, del); tr.append(td); tb.append(tr);
    }
    if (!list.length) { const tr = document.createElement('tr'), td = document.createElement('td'); td.colSpan = 5; td.className = 'kp-muted'; td.textContent = 'Henüz form tanıtılmadı. Kendi 4D1A formunuz için şablon gerekmez.'; tr.append(td); tb.append(tr); }
  }

  /* ---------- resim ---------- */
  async function loadImage(src) {
    const im = new Image(); im.src = src; await im.decode();
    const c = makeCanvas(im.naturalWidth, im.naturalHeight), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
    img = c; gray = grayFromRgba(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height, '');
  }
  async function fromFile(file) {
    let first = null;
    await eachPage(file, async (c, label, p) => { if (p === 1) { const sc = Math.min(1, MAXW / c.width), o = makeCanvas(Math.round(c.width * sc), Math.round(c.height * sc)), x = o.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, 0, 0, o.width, o.height); first = o; } });
    if (!first) throw new Error('Dosyada sayfa bulunamadı.');
    if (first.width > first.height) throw new Error('Taramanın yatay olduğu görünüyor. Formu dik (portre) tarayıp yükleyin.');
    return first.toDataURL('image/jpeg', 0.85);
  }

  /* ---------- düzenleyici ---------- */
  async function open(f) {
    cur = JSON.parse(JSON.stringify(f)); await loadImage(cur.img);
    $('fm-editor').hidden = false; $('fm-title').textContent = cur.id ? `Formu düzenle: ${cur.ad}` : 'Yeni form şablonu';
    $('fm-ad').value = cur.ad || ''; $('fm-kirmizi').checked = cur.kanal === 'kirmizi';
    $('fm-izli').checked = !!cur.izli; $('fm-izli-info').textContent = cur.izli ? izliMetni(cur.izli) : '';
    const nextQ = templateInfo(cur).n + 1; $('fm-bas').value = String(nextQ > 1 ? nextQ : 1);
    view = null; $('fm-back').hidden = true; $('fm-test-info').textContent = '';
    fit = Math.min(1, ($('fm-wrap').clientWidth || 800) / img.width); zoom = fit;
    setMode((cur.isaretler.length >= 3 || cur.izli) && !cur.alanlar.length ? 'cevap' : mode);
    dirty = !cur.id; $('fm-ad').focus({ preventScroll: true }); $('fm-editor').scrollIntoView({ block: 'start' }); list();
  }
  const izliMetni = (z) => `${z.izler.length} zamanlama izi bulundu (${z.kenar === 'sol' ? 'sol' : 'sağ'} kenar). Hizalama işareti gerekmez; şimdi alanları tanımlayın. Okurken her yuvarlak kendi satırının izinden bulunur.`;
  function izleriAra() {
    const tr = izBul(gray, img.width, img.height, 0);
    if (!tr || tr.izler.length < 8) { cur.izli = null; $('fm-izli').checked = false; $('fm-izli-info').textContent = ''; throw new Error('Formun kenarında düzenli zamanlama izi bulunamadı. Boş formu düz, kenarları tam görünecek biçimde tarayın.'); }
    cur.izli = { izler: tr.izler.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })), kenar: tr.kenar, adim: Math.round(tr.adim * 100) / 100 };
    $('fm-izli-info').textContent = izliMetni(cur.izli);
  }
  function close() { cur = null; img = null; gray = null; view = null; $('fm-editor').hidden = true; }
  function setMode(m) {
    mode = m; pts = [];
    for (const b of $('fm-modes').querySelectorAll('[role=radio]')) { const on = b.dataset.mode === m; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }
    for (const k of ['cevap', 'numara', 'kitapcik']) $(`fm-p-${k}`).hidden = k !== m;
    if (view) { view = null; $('fm-back').hidden = true; }
    prompt(); draw();
  }
  const num = (id, lo, hi, d) => Math.max(lo, Math.min(hi, parseInt($(id).value, 10) || d));
  /** Sıradaki tıklama için yönerge; alanın kaç nokta istediği. */
  function need() {
    if (mode === 'isaret') return 1;
    if (mode === 'cevap') return num('fm-adet', 1, 120, 20) > 1 ? 3 : 2;
    if (mode === 'numara') return num('fm-hane', 1, 12, 6) > 1 ? 3 : 2;
    return 2;
  }
  function prompt() {
    if (!cur) return;
    const i = pts.length, n = need(), st = (t) => `${i + 1}/${n}: ${t}`;
    let t = '';
    if (mode === 'isaret') t = `Köşelere yakın, tek başına duran dolu siyah kareleri tıklayın (en az 3, tercihen 4). Seçilen: ${cur.isaretler.length}.`;
    if (mode === 'cevap') {
      const bas = num('fm-bas', 1, 200, 1), adet = num('fm-adet', 1, 120, 20), sik = Number($('fm-sik').value);
      t = [st(`${bas}. sorunun A şıkkının ortasını tıklayın.`), st(`${bas}. sorunun son şıkkının (${LET[sik - 1]}) ortasını tıklayın.`), st(`${bas + adet - 1}. sorunun A şıkkının ortasını tıklayın.`)][i];
    }
    if (mode === 'numara') t = [st('İlk hanenin 0 yuvarlağını tıklayın.'), n === 3 ? st('Son hanenin 0 yuvarlağını tıklayın.') : st('İlk hanenin 9 yuvarlağını tıklayın.'), st('İlk hanenin 9 yuvarlağını tıklayın.')][i];
    if (mode === 'kitapcik') t = [st('A kitapçığı yuvarlağını tıklayın.'), st(`Son kitapçık (${$('fm-secenek').value.slice(-1)}) yuvarlağını tıklayın.`)][i];
    if (mode === 'ad') t = [st('Ad soyad kutusunun sol üst köşesini tıklayın.'), st('Sağ alt köşesini tıklayın.')][i];
    $('fm-step').textContent = t || '';
  }
  function addPoint(x, y) {
    if (!cur || view) return;
    const tw = img.width;
    if (mode === 'isaret') {
      const m = snapMark(gray, img.width, img.height, x, y, tw * 0.03);
      if (!m) { $('fm-step').textContent = 'Burada dolu siyah bir kare bulunamadı. İşaretin tam üstüne tıklayın.'; return; }
      if (cur.isaretler.some((q) => Math.hypot(q.x - m.x, q.y - m.y) < 3)) { $('fm-step').textContent = 'Bu işaret zaten seçili.'; return; }
      cur.isaretler.push({ x: Math.round(m.x * 10) / 10, y: Math.round(m.y * 10) / 10, a: m.a }); changed(); return;
    }
    const p = mode === 'ad' ? [Math.round(x), Math.round(y)] : snapBubble(gray, img.width, img.height, x, y, tw * 0.011);
    // çift tıklama iki adımı birden aynı yuvarlağa bağlar; bütün şıklar üst üste biner ve form yanlış okunur
    if (pts.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < tw * 0.006)) { prompt(); $('fm-step').textContent = `Bu nokta zaten seçildi. ${$('fm-step').textContent}`; return; }
    pts.push(p);
    if (pts.length < need()) { prompt(); draw(); return; }
    let f;
    if (mode === 'cevap') {
      const bas = num('fm-bas', 1, 200, 1), adet = num('fm-adet', 1, 120, 20), sik = Number($('fm-sik').value);
      f = { tur: 'cevap', bas, adet, sik, p1: pts[0], p2: pts[1], p3: adet > 1 ? pts[2] : pts[0] };
      $('fm-bas').value = String(bas + adet);
    } else if (mode === 'numara') {
      const hane = num('fm-hane', 1, 12, 6);
      f = { tur: 'numara', hane, p1: pts[0], p2: hane > 1 ? pts[1] : pts[0], p3: hane > 1 ? pts[2] : pts[1] };
    } else if (mode === 'kitapcik') f = { tur: 'kitapcik', secenek: $('fm-secenek').value, p1: pts[0], p2: pts[1] };
    else f = { tur: 'ad', p1: pts[0], p2: pts[1] };
    // numara, kitapçık ve ad tek olur: yenisi eskisinin yerine geçer
    if (f.tur !== 'cevap') cur.alanlar = cur.alanlar.filter((a) => a.tur !== f.tur);
    cur.alanlar.push(f); pts = []; changed();
  }
  function changed() { dirty = true; list(); prompt(); draw(); }
  function list() {
    const ul = $('fm-list'); ul.textContent = '';
    const item = (color, text, onDel) => {
      const li = document.createElement('li'), i = document.createElement('i'); i.style.background = color; i.setAttribute('aria-hidden', 'true');
      const sp = document.createElement('span'); sp.textContent = text; li.append(i, sp);
      if (onDel) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Sil'; b.setAttribute('aria-label', `${text}: sil`); b.addEventListener('click', onDel); li.append(b); }
      ul.append(li);
    };
    item(COLORS.isaret, `Hizalama işaretleri: ${cur.isaretler.length}`, cur.isaretler.length ? () => { cur.isaretler = []; changed(); } : null);
    cur.alanlar.slice().sort((a, b) => (a.tur === 'cevap' ? a.bas : 1e3) - (b.tur === 'cevap' ? b.bas : 1e3)).forEach((f) => {
      const t = f.tur === 'cevap' ? `Cevap alanı: ${f.bas}–${f.bas + f.adet - 1}. sorular, ${f.sik} şık` : f.tur === 'numara' ? `Öğrenci numarası: ${f.hane} hane` : f.tur === 'kitapcik' ? `Kitapçık türü: ${f.secenek.split('').join(', ')}` : KIND.ad;
      item(COLORS[f.tur], t, () => { cur.alanlar = cur.alanlar.filter((a) => a !== f); changed(); });
    });
    // tanımlanan öğelerin düğmesinde onay işareti görünür; neyin eksik kaldığı bir bakışta belli olsun
    for (const b of $('fm-modes').querySelectorAll('[role=radio]')) b.classList.toggle('is-done', b.dataset.mode === 'isaret' ? cur.isaretler.length >= 3 || !!cur.izli : cur.alanlar.some((a) => a.tur === b.dataset.mode));
    const pr = templateProblems(cur);
    $('fm-problems').textContent = pr.length ? pr.join(' ') : `Şablon hazır: ${templateInfo(cur).n} soru. "Doldurulmuş bir kâğıtla dene" ile denetleyip kaydedin.`;
  }
  function draw() {
    if (!cur) return;
    const src = view ? view.canvas : img, c = $('fm-canvas'), z = zoom * (view ? img.width / src.width : 1);
    c.width = Math.round(src.width * z); c.height = Math.round(src.height * z);
    const x = c.getContext('2d'); x.drawImage(src, 0, 0, c.width, c.height);
    if (view) { drawTest(x, z); return; }
    x.lineWidth = 2;
    for (const m of cur.isaretler) { const s = Math.sqrt(m.a) * z * 0.8 + 4; x.strokeStyle = COLORS.isaret; x.strokeRect(m.x * z - s, m.y * z - s, 2 * s, 2 * s); }
    if (cur.izli) { x.strokeStyle = COLORS.isaret; for (const p of cur.izli.izler) x.strokeRect(p.x * z - 8, p.y * z - 4, 16, 8); }
    for (const f of cur.alanlar) {
      x.strokeStyle = COLORS[f.tur];
      if (f.tur === 'ad') { x.setLineDash([6, 4]); x.strokeRect(f.p1[0] * z, f.p1[1] * z, (f.p2[0] - f.p1[0]) * z, (f.p2[1] - f.p1[1]) * z); x.setLineDash([]); continue; }
      const r = fieldRadius(f) * z, C = fieldCenters(f), flat = f.tur === 'kitapcik' ? C : C.flat();
      for (const p of flat) { x.beginPath(); x.arc(p[0] * z, p[1] * z, r, 0, Math.PI * 2); x.stroke(); }
    }
    x.strokeStyle = '#d93025'; x.lineWidth = 2;
    for (const p of pts) { x.beginPath(); x.moveTo(p[0] * z - 8, p[1] * z); x.lineTo(p[0] * z + 8, p[1] * z); x.moveTo(p[0] * z, p[1] * z - 8); x.lineTo(p[0] * z, p[1] * z + 8); x.stroke(); }
    if (cross) { x.strokeStyle = '#d93025'; x.lineWidth = 1; x.beginPath(); x.moveTo(cross[0] * z - 14, cross[1] * z); x.lineTo(cross[0] * z + 14, cross[1] * z); x.moveTo(cross[0] * z, cross[1] * z - 14); x.lineTo(cross[0] * z, cross[1] * z + 14); x.stroke(); }
  }
  /** Deneme okumasının sonucunu taramanın üstünde gösterir: yeşil işaretli, kırmızı çift, turuncu şüpheli. */
  function drawTest(x, z) {
    const s = view.s, k = x.canvas.width / s.w;
    const P = (p) => { const d = s.H[6] * p[0] + s.H[7] * p[1] + 1; return [((s.H[0] * p[0] + s.H[1] * p[1] + s.H[2]) / d) * k, ((s.H[3] * p[0] + s.H[4] * p[1] + s.H[5]) / d) * k]; };
    const sc = Math.hypot(s.H[0], s.H[3]) * k; x.lineWidth = 2.5;
    s.answers.forEach((a, q) => {
      const G = s.geo[q]; if (!G) return;
      G.c.forEach((p, j) => {
        if (!(a.sc[j] >= 0.14)) return;
        x.strokeStyle = a.st === 'cift' ? '#d93025' : a.st === 'supheli' ? '#e08a00' : '#1f9d55';
        const pp = P(p); x.beginPath(); x.arc(pp[0], pp[1], G.r * sc * 1.3, 0, Math.PI * 2); x.stroke();
      });
    });
    x.strokeStyle = '#1f9d55';
    for (const m of s.marks || []) { const pp = P(m.c); x.beginPath(); x.arc(pp[0], pp[1], m.r * sc * 1.3, 0, Math.PI * 2); x.stroke(); }
  }

  /* ---------- olaylar ---------- */
  $('fm-file').addEventListener('change', async () => {
    const f = $('fm-file').files[0]; $('fm-file').value = ''; if (!f) return;
    try { const src = await fromFile(f); await open({ ad: f.name.replace(/\.[^.]+$/, '').slice(0, 40), img: src, kanal: '', isaretler: [], alanlar: [] }); ctx.status(''); } catch (err) { ctx.fail(err); }
  });
  $('fm-izli').addEventListener('change', () => {
    if (!cur) return;
    try { if ($('fm-izli').checked) { izleriAra(); if (!cur.alanlar.length) setMode('cevap'); } else { cur.izli = null; $('fm-izli-info').textContent = ''; } changed(); } catch (err) { ctx.fail(err); }
  });
  $('fm-modes').addEventListener('click', (e) => { const b = e.target.closest('[role=radio]'); if (b) setMode(b.dataset.mode); });
  $('fm-modes').addEventListener('keydown', (e) => {
    const bs = Array.from($('fm-modes').querySelectorAll('[role=radio]')), i = bs.findIndex((b) => b.dataset.mode === mode);
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0; if (!d) return;
    e.preventDefault(); const nb = bs[(i + d + bs.length) % bs.length]; setMode(nb.dataset.mode); nb.focus();
  });
  for (const id of ['fm-bas', 'fm-adet', 'fm-sik', 'fm-hane', 'fm-secenek']) $(id).addEventListener('input', () => { pts = []; prompt(); draw(); });
  $('fm-canvas').addEventListener('click', (e) => {
    const r = e.currentTarget.getBoundingClientRect(), k = e.currentTarget.width / r.width;
    cross = null; addPoint((e.clientX - r.left) * k / zoom, (e.clientY - r.top) * k / zoom);
  });
  $('fm-canvas').addEventListener('keydown', (e) => {
    if (!cur || view) return;
    const st = (e.shiftKey ? 20 : 2) / zoom, mv = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
    if (mv) { e.preventDefault(); cross = cross || [img.width / 2, img.height / 2]; cross = [Math.max(0, Math.min(img.width - 1, cross[0] + mv[0])), Math.max(0, Math.min(img.height - 1, cross[1] + mv[1]))]; draw(); return; }
    if (e.key === 'Enter' && cross) { e.preventDefault(); addPoint(cross[0], cross[1]); }
  });
  const setZoom = (z) => { zoom = Math.max(fit * 0.5, Math.min(4, z)); draw(); };
  $('fm-zoom-in').addEventListener('click', () => setZoom(zoom * 1.5));
  $('fm-zoom-out').addEventListener('click', () => setZoom(zoom / 1.5));
  $('fm-undo').addEventListener('click', () => {
    if (!cur) return;
    if (pts.length) pts.pop(); else if (mode === 'isaret') cur.isaretler.pop(); else { const i = cur.alanlar.map((a) => a.tur).lastIndexOf(mode); if (i >= 0) cur.alanlar.splice(i, 1); }
    changed();
  });
  $('fm-cancel').addEventListener('click', () => { if (!dirty || window.confirm('Form şablonundaki değişiklikler kaydedilmedi. Kaydetmeden kapatılsın mı?')) close(); });
  for (const id of ['fm-ad', 'fm-kirmizi']) $(id).addEventListener('change', () => { dirty = true; });
  window.addEventListener('beforeunload', (e) => { if (cur && dirty) { e.preventDefault(); e.returnValue = ''; } });
  $('fm-back').addEventListener('click', () => { view = null; $('fm-back').hidden = true; draw(); });
  function current() {
    cur.ad = $('fm-ad').value.trim() || 'Adsız form'; cur.kanal = $('fm-kirmizi').checked ? 'kirmizi' : '';
    cur.tw = img.width; cur.th = img.height;
    const d = img.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, img.width, img.height).data;
    cur.imza = templateSignature(grayFromRgba(d, img.width, img.height, cur.kanal), img.width, img.height);
    return cur;
  }
  $('fm-test').addEventListener('change', async () => {
    const f = $('fm-test').files[0]; $('fm-test').value = ''; if (!f || !cur) return;
    const pr = templateProblems(cur); if (pr.length) { ctx.fail(new Error(pr[0])); return; }
    try {
      let c = null; await eachPage(f, async (cv, l, p) => { if (p === 1) c = cv; });
      if (!cur) return; // dosya açılırken düzenleyici kapatıldı
      const s = await readTemplateCanvas(c, { ...current(), id: cur.id || 0 });
      if (!s.ok) { $('fm-test-info').textContent = s.error; return; }
      const marked = s.answers.filter((a) => a.pick >= 0).length, flag = s.answers.filter((a) => a.st === 'supheli' || a.st === 'cift').length;
      $('fm-test-info').textContent = `Deneme okuması: ${s.n} sorudan ${marked} işaretli, ${flag} kontrol gerektiren${templateInfo(cur).numara ? `, numara ${s.no || 'okunamadı'}` : ''}${templateInfo(cur).kitapcik ? `, kitapçık ${s.booklet || 'boş'}` : ''}. ${s.warn || ''} Halkalar okunan işaretleri gösterir; yanlış yerdeyse alanı silip yeniden tanımlayın.`.trim();
      view = { canvas: c, s }; $('fm-back').hidden = false; draw();
    } catch (err) { ctx.fail(err); }
  });
  $('fm-save').addEventListener('click', async () => {
    if (!cur) return;
    const pr = templateProblems(cur); if (pr.length) { ctx.fail(new Error(pr[0])); return; }
    try {
      const rec = current(); const id = await DB.put('form', rec); cur.id = id; dirty = false;
      $('fm-title').textContent = `Formu düzenle: ${rec.ad}`; ctx.status(`"${rec.ad}" form şablonu kaydedildi. Sınav ayarlarında "Cevap kâğıdı formu" olarak seçebilirsiniz.`);
      await ctx.onChange();
    } catch (err) { ctx.fail(err); }
  });

  return { render };
}
