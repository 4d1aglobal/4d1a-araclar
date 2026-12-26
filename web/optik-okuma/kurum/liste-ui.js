// Öğrenciler → listeyi başka yazılımdan alma: dosya (bütün sayfalar) ya da yapıştırılan tablo okunur; sütunlar tanınmazsa
// eşleme penceresi açılır. Aynı düzendeki dosyanın eşlemesi hatırlanır. Liste bu bilgisayarda okunur.
import { loadScript } from '../../assets/js/ba.js';
import * as DB from './db.js';
import { parseCsv } from './analiz.js';
import { dosyaMetni } from './aktarim-ui.js';
import { COLS, findColumns, signature, studentsFromMap, joinLists, compareLists } from './liste.js';

const VENDOR = new URL('../../vendor/', import.meta.url).href, KAYIT = 'liste-esleme';
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };

async function sheetsOf(src) {
  if (typeof src === 'string') return [{ ad: 'Yapıştırılan tablo', rows: parseCsv(src) }];
  if (!/\.xlsx?$/i.test(src.name)) return [{ ad: src.name, rows: parseCsv(await dosyaMetni(src)) }];
  await loadScript(`${VENDOR}xlsx@0.20.3/xlsx.full.min.js`);
  const X = window.XLSX, wb = X.read(await src.arrayBuffer(), { type: 'array' });
  return wb.SheetNames.map((ad) => ({ ad, rows: X.utils.sheet_to_json(wb.Sheets[ad], { header: 1, raw: false, defval: '', blankrows: true }) }));
}
const kayitlar = async () => ((await DB.get('ayar', KAYIT)) || {}).liste || [];

/**
 * Dosyadan (File) ya da yapıştırılan metinden öğrenci listesi. Başlıklar tanınıyorsa doğrudan, tanınmıyorsa eşleme penceresiyle.
 * Döner: { list, errors, note } ya da null (vazgeçildi).
 */
export async function ogrenciAl(src, students) {
  const sheets = (await sheetsOf(src)).filter((s) => s.rows.some((r) => r.some((c) => String(c ?? '').trim())));
  if (!sheets.length) throw new Error('Dosyada öğrenci satırı bulunamadı.');
  const eski = await kayitlar();
  for (const s of sheets) {
    s.m = { ...findColumns(s.rows), sube: '', uzun: '' }; s.imza = signature(s.rows, s.m.bas);
    const k = eski.find((x) => x.imza === s.imza && s.imza);
    if (k) s.m = { bas: s.m.bas, cols: k.cols, sube: '', uzun: k.uzun, tanindi: true };
    s.r = studentsFromMap(s.rows, s.m);
  }
  const ok = sheets.filter((s) => s.m.tanindi && s.r.list.length && !s.r.tc && !(s.r.uzun && s.m.uzun !== 'son6'));
  const ask = sheets.some((s) => s.m.tanindi && (s.r.tc || (s.r.uzun && s.m.uzun !== 'son6'))); // numara sütunu karar istiyor
  let res, ek = '';
  if (ok.length && !ask) {
    res = joinLists(ok.map((s) => ({ ad: s.ad, ...s.r })));
    const dis = sheets.filter((s) => !ok.includes(s));
    if (ok.length > 1) ek += ` ${ok.length} sayfa okundu.`;
    if (dis.length) ek += ` Öğrenci listesi bulunamayan sayfalar alınmadı: ${dis.map((s) => s.ad).join(', ')}.`;
  } else {
    // tanınan başlıkta hiç geçerli satır yoksa neden, eşleme penceresinde görünür
    res = await esle(sheets); if (!res) return null;
    const s = res.sheet;
    if (res.imza) { const liste = [{ imza: res.imza, cols: s.m.cols, uzun: s.m.uzun }, ...eski.filter((x) => x.imza !== res.imza)].slice(0, 10); await DB.put('ayar', { id: KAYIT, liste }).catch(() => {}); }
  }
  const d = compareLists(res.list, students), nm = (l, f) => l.slice(0, 5).map(f).join(', ') + (l.length > 5 ? ' …' : '');
  if (d.adDegisen.length) ek += ` ${d.adDegisen.length} numaranın adı değişti: ${nm(d.adDegisen, (x) => `${x.no} ${x.eski} → ${x.yeni}`)}.`;
  if (d.eksik.length) ek += ` Bu şubelerde kayıtlı ${d.eksik.length} öğrenci dosyada yok, panelde bırakıldı: ${nm(d.eksik, (x) => `${x.no} ${x.ad}`)}.`;
  return { list: res.list, errors: res.errors, note: ek };
}

/** Eşleme penceresi. Döner: { list, errors, sheet, imza } ya da null. */
function esle(sheets) {
  return new Promise((resolve) => {
    const dlg = el('dialog', null, 'kp-dialog ak-dialog'), form = el('form'), bar = el('div', null, 'kp-bar'), info = el('p'), err = el('p', '', 'kp-low');
    dlg.id = 'le-dialog'; dlg.setAttribute('aria-labelledby', 'le-h'); info.id = 'le-info'; info.setAttribute('role', 'status');
    const h = el('h3', 'Sütunları eşleyin', 'kp-h3'); h.id = 'le-h';
    const field = (id, lbl, ctl) => { const f = el('div', null, 'ba-field'), l = el('label', lbl); ctl.id = id; l.htmlFor = id; f.append(l, ctl); bar.append(f); return f; };
    let s = sheets.find((x) => x.m.tanindi) || sheets[0], out = null;
    const sayfa = el('select'); sheets.forEach((x, i) => sayfa.add(new Option(x.ad, i))); sayfa.value = String(sheets.indexOf(s));
    field('le-sayfa', 'Sayfa', sayfa).hidden = sheets.length < 2;
    const bas = el('input'); bas.type = 'number'; bas.min = 1; field('le-bas', 'İlk öğrencinin satırı', bas);
    const sel = {}; for (const c of COLS.filter((x) => x.ad)) { sel[c.k] = el('select'); field(`le-${c.k}`, c.ad, sel[c.k]); }
    const sube = el('input'); sube.maxLength = 14; const subeF = field('le-hepsi', 'Hepsinin şubesi (isteğe bağlı)', sube);
    const uzun = el('select'); uzun.add(new Option('Bu satırları alma', '')); uzun.add(new Option('Son 6 haneyi öğrenci numarası yap', 'son6')); const uzunF = field('le-uzun', '6 haneden uzun numaralar', uzun);
    const wrap = el('div', null, 'kp-tablewrap'), tbl = el('table', null, 'kp-table'), th = el('tr'), tb = el('tbody'), hd = el('thead'); for (const t of ['No', 'Ad soyad', 'Şube', 'Veli telefonu']) th.append(el('th', t)); hd.append(th); tbl.append(hd, tb); wrap.append(tbl);
    const ok = el('button', 'Listeye al', 'ba-btn ba-btn-primary'), no = el('button', 'Vazgeç', 'ba-btn'), act = el('div', null, 'ba-actions'); ok.type = 'submit'; ok.id = 'le-ok'; no.type = 'button'; act.append(ok, no);
    form.append(h, el('p', 'Hangi sütunda hangi bilginin olduğunu gösterin. Başlık satırı olan dosyalarda seçiminiz hatırlanır; aynı düzendeki sonraki liste doğrudan alınır.', 'kp-muted'), bar, info, err, wrap, act); dlg.append(form); document.body.append(dlg);

    function columns() {
      const W = Math.max(0, ...s.rows.map((r) => r.length)), b = s.m.bas, name = (c) => { let n = '', k = c; do { n = String.fromCharCode(65 + (k % 26)) + n; k = Math.floor(k / 26) - 1; } while (k >= 0); return n; };
      for (const k in sel) {
        sel[k].textContent = ''; sel[k].add(new Option('Yok', '-1'));
        for (let c = 0; c < W; c++) { const t = String((b > 0 && s.rows[b - 1][c]) || '').trim(), v = String((s.rows[b] || [])[c] ?? '').trim(); if (t || v) sel[k].add(new Option(`${name(c)}: ${t || '–'}${v ? ` (ör. ${v.slice(0, 24)})` : ''}`, c)); }
        sel[k].value = String(s.m.cols[k]); if (sel[k].selectedIndex < 0) sel[k].value = '-1';
      }
      bas.value = b + 1; bas.max = s.rows.length; sube.value = s.m.sube; uzun.value = s.m.uzun;
    }
    function draw() {
      out = studentsFromMap(s.rows, s.m); tb.textContent = '';
      for (const x of out.list.slice(0, 5)) { const tr = el('tr'); for (const v of [x.disNo ? `${x.no} (${x.disNo})` : x.no, x.ad, x.sinif, x.veliTel]) tr.append(el('td', v)); tb.append(tr); }
      const eksik = s.m.cols.no < 0 ? 'Öğrenci no sütununu seçin.' : s.m.cols.ad < 0 ? 'Ad soyad sütununu seçin.' : '';
      info.textContent = eksik || `${out.list.length} öğrenci alınacak${out.errors.length ? `, ${out.errors.length} satır atlanacak: ${out.errors.slice(0, 2).join(' ')}${out.errors.length > 2 ? ' …' : ''}` : '.'}`;
      err.textContent = out.tc ? 'Seçilen numara sütununda T.C. kimlik numaraları var; bunlar panele alınmaz. Okul ya da kurum numarası sütununu seçin.' : out.uzun && s.m.uzun !== 'son6' ? `${out.uzun} numara 6 haneden uzun; cevap kâğıdında 6 hane kodlanabilir. Son 6 haneyi kullanırsanız tam numara da saklanır ve yazılımınıza giden dosyaya yazılabilir.` : '';
      uzunF.hidden = !out.uzun; subeF.hidden = s.m.cols.sinif >= 0 || s.m.cols.sube >= 0; ok.disabled = !!eksik || !out.list.length;
    }
    const done = (v) => { dlg.close(); dlg.remove(); resolve(v); };
    sayfa.addEventListener('change', () => { s = sheets[+sayfa.value]; columns(); draw(); });
    bas.addEventListener('change', () => { s.m.bas = Math.max(0, Math.min(s.rows.length - 1, (Math.round(+bas.value) || 1) - 1)); columns(); draw(); });
    for (const k in sel) sel[k].addEventListener('change', () => { s.m.cols = { ...s.m.cols, [k]: +sel[k].value }; draw(); });
    sube.addEventListener('input', () => { s.m.sube = sube.value.trim(); draw(); });
    uzun.addEventListener('change', () => { s.m.uzun = uzun.value; draw(); });
    no.addEventListener('click', () => done(null)); dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    form.addEventListener('submit', (e) => { e.preventDefault(); if (!ok.disabled) done({ list: out.list, errors: out.errors, sheet: s, imza: signature(s.rows, s.m.bas) }); });
    columns(); draw(); dlg.showModal(); (s.m.cols.no < 0 ? sel.no : ok.disabled ? sel.no : ok).focus();
  });
}

/** "Yapıştırarak al" düğmesi: başka programda kopyalanan tablo. onText(metin) çağrılır. */
export function initYapistir(onText) {
  const b = el('button', 'Yapıştırarak al', 'ba-btn'); b.type = 'button'; b.id = 'st-paste'; document.getElementById('st-export').before(b);
  b.addEventListener('click', () => {
    const dlg = el('dialog', null, 'kp-dialog ak-dialog'), form = el('form'), h = el('h3', 'Listeyi yapıştırın', 'kp-h3'), f = el('div', null, 'ba-field'), l = el('label', 'Kopyalanan tablo'), t = el('textarea');
    h.id = 'yp-h'; dlg.setAttribute('aria-labelledby', 'yp-h'); t.id = 'yp-text'; t.rows = 10; t.className = 'kp-mono'; l.htmlFor = 'yp-text'; f.append(l, t);
    const ok = el('button', 'Devam', 'ba-btn ba-btn-primary'), no = el('button', 'Vazgeç', 'ba-btn'), act = el('div', null, 'ba-actions'); ok.type = 'submit'; ok.id = 'yp-ok'; no.type = 'button'; act.append(ok, no);
    form.append(h, el('p', 'Öğrenci listesini kullandığınız programda ya da Excel\'de seçip kopyalayın, buraya yapıştırın. Yapıştırdığınız liste bu bilgisayarda kalır.', 'kp-muted'), f, act); dlg.append(form); document.body.append(dlg);
    const done = () => { dlg.close(); dlg.remove(); b.focus(); };
    no.addEventListener('click', done); dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(); });
    form.addEventListener('submit', (e) => { e.preventDefault(); const v = t.value; if (!v.trim()) { t.focus(); return; } done(); onText(v); });
    dlg.showModal(); t.focus();
  });
}
