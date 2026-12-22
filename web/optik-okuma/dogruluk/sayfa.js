// Doğruluk testi sayfası: test formu + talimat PDF'i üretir, taranan test kâğıtlarını okuyup beklenenle karşılaştırır.
// Kâğıtlar yalnızca bu bilgisayarda okunur; hiçbir şey ağa gönderilmez.
import { createDropzone, setProgress, downloadBlob, showError } from '../../assets/js/ba.js';
import * as O from '../logic.js';
import { studentFormsPdf, pagesPdf, makeCanvas } from '../form.js';
import { readCanvas, eachPage } from '../okuyucu.js';
import { KIT_TAG, KINDS, newKitCode, plan, instruction, compare, summarize, csvSatirlari, tabloOku, sahaKarsilastir } from './hesap.js';

const $ = (id) => document.getElementById(id);
const pct = (a, b) => (b ? `%${(a / b * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}` : '–');
const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
const kitOk = (s) => /^[2-9A-HJ-NP-Z]{4}$/.test(s);
const cfg = () => ({ kit: $('dt-kit').value.trim().toUpperCase(), count: Math.max(1, Math.min(40, +$('dt-count').value || 12)), n: +$('dt-n').value });

$('dt-kit').value = newKitCode();
$('dt-new').addEventListener('click', () => { $('dt-kit').value = newKitCode(); });

/* ---------- kit: formlar ve talimatlar ---------- */
$('dt-forms').addEventListener('click', async () => {
  const c = cfg(); showError($('dt-error'), null);
  if (!kitOk(c.kit)) { showError($('dt-error'), 'Kit kodu 4 karakter olmalı (rakam ve büyük harf).'); return; }
  $('dt-forms').disabled = true;
  try {
    const list = Array.from({ length: c.count }, (_, i) => ({ name: `Doğruluk testi · kâğıt ${i + 1}/${c.count}`, cls: `Kit ${c.kit}`, no: '', qr: O.qrText({ exam: KIT_TAG + c.kit, no: String(i + 1) }) }));
    const pdf = await studentFormsPdf(c.n, 5, 'Doğruluk testi', list, { booklet: true }, (i, n) => { $('dt-status').textContent = `Formlar hazırlanıyor: ${i} / ${n}`; });
    downloadBlob(pdf, `dogruluk-testi-formlar-${c.kit}.pdf`);
    $('dt-status').textContent = `${c.count} test formu hazırlandı. Şimdi talimatları indirin.`;
  } catch (err) { showError($('dt-error'), err.message || 'Formlar hazırlanamadı.'); }
  $('dt-forms').disabled = false;
});

/** Bir kâğıdın talimat sayfası (A4, 150 dpi). */
function instructionPage(p, total) {
  const ppm = 150 / 25.4, W = Math.round(210 * ppm), H = Math.round(297 * ppm), c = makeCanvas(W, H), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.fillStyle = '#000'; x.textBaseline = 'alphabetic';
  const T = (s, mmx, mmy, size, w = 400, col = '#000') => { x.fillStyle = col; x.font = `${w} ${size * ppm}px Arial, Helvetica, sans-serif`; x.fillText(s, mmx * ppm, mmy * ppm); };
  T(`Doğruluk testi · Kit ${p.kit} · kâğıt ${p.idx}/${total}`, 15, 20, 6, 700);
  T('Bu sayfa doldurma talimatıdır; taranmaz. Yalnızca aynı numaralı test formunu kurşun kalemle doldurun.', 15, 28, 3.4, 400, '#444');
  T('Formun karekodunu karalamayın. Ad kutusuna bir şey yazmanız gerekmez.', 15, 33, 3.4, 400, '#444');
  T(`Öğrenci numarası alanına kodlayın:  ${p.no.split('').join(' ')}`, 15, 44, 4.6, 700);
  T(`Kitapçık türü:  ${p.booklet}`, 15, 52, 4.6, 700);
  const cols = Math.ceil(p.n / 30), rows = Math.ceil(p.n / cols), cw = 180 / cols, top = 64, lh = Math.min(7, (280 - top) / rows), fs = cols > 2 ? 3.0 : 3.6;
  T('Soru', 15, top - 3, 3, 700, '#666');
  for (let i = 0; i < p.n; i++) {
    const col = Math.floor(i / rows), row = i % rows, mx = 15 + col * cw, my = top + 3 + row * lh;
    if (row % 2 === 0) { x.fillStyle = '#f2f4f8'; x.fillRect((mx - 1) * ppm, (my - lh * 0.72) * ppm, (cw - 2) * ppm, lh * ppm); }
    const it = p.items[i];
    T(String(i + 1), mx, my, fs, 700);
    T(instruction(it), mx + 9, my, fs, it.kind === 'tek' ? 400 : 700, it.kind === 'tek' ? '#000' : '#7a3b00');
  }
  return c;
}
$('dt-guide').addEventListener('click', async () => {
  const c = cfg(); showError($('dt-error'), null);
  if (!kitOk(c.kit)) { showError($('dt-error'), 'Kit kodu 4 karakter olmalı (rakam ve büyük harf).'); return; }
  $('dt-guide').disabled = true;
  try {
    const pages = []; for (let i = 1; i <= c.count; i++) pages.push(instructionPage(plan(c.kit, i, c.n, 5), c.count));
    downloadBlob(await pagesPdf(pages, 0.85), `dogruluk-testi-talimatlar-${c.kit}.pdf`);
    $('dt-status').textContent = `${c.count} talimat sayfası hazırlandı.`;
  } catch (err) { showError($('dt-error'), err.message || 'Talimatlar hazırlanamadı.'); }
  $('dt-guide').disabled = false;
});

/* ---------- okuma ve karşılaştırma ---------- */
let results = [], pages = [], busy = false;
async function readFiles(files) {
  if (busy || !files.length) return;
  busy = true; showError($('dt-error'), null);
  for (const f of files) {
    try {
      await eachPage(f, async (c, label, p, tot) => {
        setProgress($('dt-progress'), (p - 1) / tot * 100, `${label} okunuyor…`);
        const s = await readCanvas(c, null), dpi = Math.round(c.width / (210 / 25.4));
        URL.revokeObjectURL(s.img);
        const pg = { label, dpi, ok: s.ok, why: s.error || '' };
        if (s.ok && s.qr && s.qr.exam.startsWith(KIT_TAG) && /^\d+$/.test(s.qr.no)) {
          const kit = s.qr.exam.slice(KIT_TAG.length), idx = +s.qr.no;
          const dup = results.findIndex((r) => r.kit === kit && r.idx === idx);
          const r = { ...compare(plan(kit, idx, s.n, s.choices), s), kit, label, dpi, kalite: s.kalite, sc: s.answers.map((a) => a.sc) };
          if (dup >= 0) results[dup] = r; else results.push(r);
          pg.kagit = `Kit ${kit} · kâğıt ${idx}`;
        } else if (s.ok) pg.why = 'Karekod okunamadı ya da bu bir doğruluk testi formu değil.';
        pages.push(pg);
      });
    } catch (err) { pages.push({ label: f.name, ok: false, why: err.message }); }
  }
  setProgress($('dt-progress'), null); busy = false; render();
}
createDropzone({ el: $('dt-drop'), accept: 'application/pdf,.pdf,image/*', multiple: true, onFiles: readFiles });
$('dt-clear').addEventListener('click', () => { results = []; pages = []; render(); });

function render() {
  results.sort((a, b) => a.kit.localeCompare(b.kit) || a.idx - b.idx);
  const S = summarize(results), box = $('dt-report');
  box.hidden = !pages.length;
  const tiles = $('dt-tiles'); tiles.textContent = '';
  const tile = (l, v) => { const d = el('div'); d.append(el('span', l), el('b', String(v))); tiles.append(d); };
  tile('Test kâğıdı', S.kagit); tile('İşaret', S.tot.n); tile('Kendiliğinden doğru', pct(S.tot.dogru, S.tot.n)); tile('Kontrol kuyruğuna düşen', pct(S.tot.kuyruk, S.tot.n));
  tile('Sessiz hata', `${S.tot.hata} (${pct(S.tot.hata, S.tot.n)})`); tile('Sessiz hatalı kâğıt', `${S.hataliKagit}/${S.kagit}${S.kagitUst != null ? ` (%95 üst sınır ${pct(S.kagitUst * 1e4, 1e4)})` : ''}`);
  tile('Kâğıt başına kontrol', S.kagit ? (S.tot.kuyruk / S.kagit).toFixed(1).replace('.', ',') : '–');
  tile('Numara doğru', `${S.noOk}/${S.kagit}`); tile('Kitapçık doğru', `${S.bkOk}/${S.kagit}`);
  const tb = $('dt-kinds'); tb.textContent = '';
  for (const [k, ad] of Object.entries(KINDS)) {
    const b = S.by[k]; if (!b.n) continue;
    const tr = document.createElement('tr');
    for (const [v, n] of [[ad], [b.n, 1], [`${b.dogru} (${pct(b.dogru, b.n)})`, 1], [`${b.kuyruk} (${pct(b.kuyruk, b.n)})`, 1], [`${b.hata} (${pct(b.hata, b.n)})`, 1]]) { const td = el('td', v, n ? 'n' : ''); if (v === `${b.hata} (${pct(b.hata, b.n)})` && b.hata) td.classList.add('dt-bad'); tr.append(td); }
    tb.append(tr);
  }
  const eb = $('dt-errors'); eb.textContent = '';
  for (const e of S.errors.slice(0, 300)) { const tr = document.createElement('tr'); for (const v of [e.kagit, e.soru, e.tur, e.beklenen, e.okunan]) tr.append(el('td', String(v))); eb.append(tr); }
  for (const r of results) {
    if (!r.no.ok || !r.booklet.ok) { const tr = document.createElement('tr'); for (const v of [r.idx, '–', !r.no.ok ? 'Öğrenci numarası' : 'Kitapçık', !r.no.ok ? r.no.beklenen : r.booklet.beklenen, (!r.no.ok ? r.no.okunan : r.booklet.okunan) || 'boş']) tr.append(el('td', String(v))); eb.append(tr); }
  }
  $('dt-errors-none').hidden = !!eb.children.length || !results.length;
  const pb = $('dt-pages'); pb.textContent = '';
  for (const p of pages) { const tr = document.createElement('tr'); for (const v of [p.label, p.kagit || '–', `${p.dpi || '–'} dpi`, p.kagit ? 'Karşılaştırıldı' : p.why]) tr.append(el('td', String(v))); pb.append(tr); }
  $('dt-verdict').textContent = !results.length ? 'Henüz karşılaştırılan test kâğıdı yok.'
    : S.tot.hata === 0 ? `${S.tot.n} işaretin hiçbirinde sessiz hata yok: yanlış okunabilecek her işaret kontrol kuyruğuna düştü.`
      : `${S.tot.n} işaretin ${S.tot.hata} tanesi sessizce yanlış okundu. Aşağıdaki listeyi ve tarama ayarlarını (çözünürlük, gri ton) kontrol edin.`;
}

/** Raporun makinece okunur hâli: kâğıt görüntüsü ve kişisel veri içermez. */
function reportJson() {
  return { arac: 'optik-okuma-dogruluk', surum: 2, tarih: new Date().toISOString(), ozet: summarize(results), sayfalar: pages, kagitlar: results.map((r) => ({ kit: r.kit, kagit: r.idx, dpi: r.dpi, no: r.no, kitapcik: r.booklet, kalite: r.kalite, koyuluk: r.sc, sorular: r.q.map((x) => [x.kind, x.sonuc, x.okunan, x.st]) })) };
}
$('dt-json').addEventListener('click', () => { if (results.length) downloadBlob(new Blob([JSON.stringify(reportJson(), null, 1)], { type: 'application/json' }), `dogruluk-raporu-${new Date().toISOString().slice(0, 10)}.json`); });
$('dt-csv').addEventListener('click', () => {
  if (!results.length) return;
  const rows = [['Kit', 'Kağıt', 'Soru', 'Tür', 'Beklenen', 'Okunan', 'Okuyucu durumu', 'Sonuç']];
  for (const r of results) for (const x of r.q) rows.push([r.kit, r.idx, x.i + 1, KINDS[x.kind], x.beklenen, x.okunan, x.st, { dogru: 'doğru', kuyruk: 'kuyruk', hata: 'SESSİZ HATA' }[x.sonuc]]);
  downloadBlob(new Blob(['\uFEFF' + rows.map((r) => r.map((c) => (/[;"]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(';')).join('\r\n')], { type: 'text/csv' }), 'dogruluk-raporu.csv');
});
render();

/* ---------- saha testi: elle sayım tablosuyla karşılaştırma ---------- */
let saha = null;
$('st-karsilastir').addEventListener('click', async () => {
  const fd = $('st-dogru').files[0], fos = Array.from($('st-okunan').files), fo = fos[0], err = $('dt-error');
  showError(err, null);
  if (!fd || !fo) { showError(err, 'Doğru tabloyu ve panelin sonuç tablosunu seçin.'); return; }
  try {
    // birden çok sonuç tablosu (ör. tarayıcı başına ayrı sınav) tek listede birleştirilir; toplam bu listeden hesaplanır
    const d = tabloOku(csvSatirlari(await fd.text())), parts = await Promise.all(fos.map(async (f) => tabloOku(csvSatirlari(await f.text()))));
    const o = { hata: parts.map((x) => x.hata).filter(Boolean).join(' '), satirlar: parts.flatMap((x) => x.satirlar) };
    if (d.hata || o.hata) { showError(err, `${d.hata ? 'Doğru tablo: ' + d.hata : ''} ${o.hata ? 'Sonuç tablosu: ' + o.hata : ''}`.trim()); return; }
    const S = sahaKarsilastir(d.satirlar, o.satirlar.map((r) => ({ no: r.no, kitapcik: r.kitapcik, cevaplar: r.cevaplar })));
    saha = S; $('st-sonuc').hidden = false;
    const ust = S.kagitUst == null ? '–' : pct(S.kagitUst * 1e4, 1e4);
    $('st-verdict').textContent = !S.kagit ? 'Numarası iki tabloda da bulunan kâğıt yok.' : S.eslesmeEksik ? `Önce eşleşmeyen kâğıtları çözün: ${S.okunmayan.length} kâğıt kendi numarasıyla okunmamış, ${S.fazla.length} okunan numara doğru tabloda yok, ${S.numarasiz} kâğıt numarasız, ${S.tekrarNo} numara doğru tabloda iki kez, ${S.uzunlukFarki} kâğıtta soru sayısı farklı. Şimdilik ${S.kagit} kâğıtta ${S.hataliKagit} sessiz hatalı kâğıt var; numara hataları da hata sayılır.` : S.kagitUst != null && S.kagitUst <= 0.005 ? `Hedef tuttu: ${S.kagit} kâğıtta ${S.hataliKagit} sessiz hatalı kâğıt; %95 üst sınır ${ust}.` : `Hedef henüz gösterilemedi: ${S.kagit} kâğıtta ${S.hataliKagit} sessiz hatalı kâğıt; %95 üst sınır ${ust} (hedef ≤ %0,5; 0 hatayla en az 736 kâğıt gerekir).`;
    const tiles = $('st-tiles'); tiles.textContent = '';
    const tile = (l, v) => { const x = el('div'); x.append(el('span', l), el('b', String(v))); tiles.append(x); };
    tile('Karşılaştırılan kâğıt', S.kagit); tile('Sessiz hatalı kâğıt', S.hataliKagit); tile('%95 üst sınır', ust);
    tile('Başka şık okunan soru', S.baskaSik); tile('İşaretli olup boş okunan', S.bosOkunan); tile('Kitapçığı yanlış', S.kitapcikHata);
    tile('Belirsiz (hakem de karar veremedi)', S.belirsiz); tile('Numara doğru', S.numaraDogru == null ? '–' : pct(S.numaraDogru * 1e4, 1e4)); tile('Okunmamış / fazla / numarasız', `${S.okunmayan.length} / ${S.fazla.length} / ${S.numarasiz}`);
    const tb = $('st-hatalar'); tb.textContent = '';
    for (const e of S.hatalar.slice(0, 500)) { const tr = document.createElement('tr'); [e.no, e.soru, e.beklenen, e.okunan].forEach((v, i) => tr.append(el('td', String(v), i === 1 ? 'n' : ''))); tb.append(tr); }
  } catch (e) { showError(err, e.message || String(e)); }
});
$('st-json').addEventListener('click', () => {
  if (!saha) return;
  const { hatalar, okunmayan, fazla, ...ozet } = saha;
  const rapor = { arac: 'optik-okuma-saha-testi', surum: 1, tarih: new Date().toISOString(), ...ozet, okunmayanSayi: okunmayan.length, fazlaSayi: fazla.length,
    hataTurleri: hatalar.reduce((m, e) => { const k = `${e.beklenen}→${e.okunan}`; m[k] = (m[k] || 0) + 1; return m; }, {}) };
  downloadBlob(new Blob([JSON.stringify(rapor, null, 1)], { type: 'application/json' }), 'saha-testi-ozet.json');
});
