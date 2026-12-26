// Sonuçlar → "Kurum yazılımına dosya hazırla": sütun düzenini tabloyla kurma, adıyla kaydetme, tanım ya da örnek dosyadan
// çıkarma, indirme. İçe aktar sekmesindeki kayıtlı alan tanımları da buradadır. Hiçbir veri ağa gitmez.
import { downloadBlob, showError } from '../../assets/js/ba.js';
import * as DB from './db.js';
import { fieldsFromDef, guessFields, EXPORT_PRESETS, encode1254 } from './aktar.js';
import { FIELDS, OPTS, DOSYA, parseDuzen, duzenText, fieldName, buildLines, columnsOf, duzenFromFields, readDuzenFile, cleanDuzen } from './duzen.js';

const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const KAYIT = 'aktarim-duzenler', TANIM = 'aktarim-tanimlar'; // 'ayar' deposundaki kayıtlar
const same = (a, b) => a.toLocaleLowerCase('tr-TR') === b.toLocaleLowerCase('tr-TR');
export async function dosyaMetni(f) {
  const t = await f.text();
  return t.includes('\uFFFD') ? new TextDecoder('windows-1254').decode(await f.arrayBuffer()) : t;
}

/** ctx: { status, fail, fileSafe, publishOk, exam(), rows(), students() } */
export function initAktarim(ctx) {
  let aktarim = { id: 'aktarim', duzen: EXPORT_PRESETS[1].duzen, enc: '1254', ...OPTS }, duzenler = [];
  const box = $('rs-fixed-box'), layout = $('rs-layout'), preset = $('rs-preset');

  /* ---------- ayarlar ↔ form ---------- */
  const opts = () => ({ ayrac: $('ak-ayrac').value === 'tab' ? '\t' : $('ak-ayrac').value, bos: $('ak-bos').value, cift: $('ak-cift').value, ondalik: $('ak-ondalik').value, ascii: $('ak-ascii').checked, baslik: $('ak-baslik').checked });
  const setSel = (id, v) => { const s = $(id); if (![...s.options].some((o) => o.value === v)) s.add(new Option(v, v)); s.value = v; };
  function show(d) {
    layout.value = d.duzen; $('rs-enc').value = d.enc;
    setSel('ak-ayrac', d.ayrac === '\t' ? 'tab' : d.ayrac); setSel('ak-bos', d.bos); setSel('ak-cift', d.cift); setSel('ak-ondalik', d.ondalik);
    $('ak-ascii').checked = d.ascii; $('ak-baslik').checked = d.baslik;
    draw(); preview();
  }
  async function save() { aktarim = { ...aktarim, duzen: layout.value, enc: $('rs-enc').value, ...opts() }; await DB.put('ayar', aktarim).catch(() => {}); }

  /* ---------- önizleme ---------- */
  const rowsNow = () => { const m = new Map(ctx.students().map((s) => [s.no, s.disNo])); return ctx.rows().map((r) => ({ ...r, disNo: m.get(r.no) })); };
  function preview() {
    const ex = ctx.exam(), L = parseDuzen(layout.value), o = opts(), n = ex ? ex.n : 40, rows = rowsNow();
    const list = rows.length ? rows : [{ no: '1042', booklet: 'A', ad: 'Ayşe Yılmaz', sinif: '12-A', answers: 'ABCDE'.repeat(Math.ceil(n / 5)).slice(0, n) }];
    const r = buildLines(L.fields, list, ex, o), len = r.lines[0].length;
    $('rs-layout-info').textContent = [...L.errors, ...r.errors].join(' ') || [o.ayrac ? `${L.fields.length} alan, ayraçlı dosya; genişlikler kullanılmaz.` : `Satır uzunluğu ${len} karakter${rows.length ? '' : ' (örnek öğrenciyle)'}.`, ...r.notes].join(' ');
    $('rs-layout-info').classList.toggle('ak-pre-bad', !!(L.errors.length || r.errors.length));
    $('rs-layout-preview').textContent = [...(r.header ? [r.header] : []), ...r.lines.slice(0, 3)].join('\n').replace(/ /g, '·').replace(/\t/g, '→') || ' ';
    $('ak-baslik-l').hidden = !o.ayrac;
    return { L, r, rows };
  }

  /* ---------- alan tablosu (metin düzenini yazar) ---------- */
  function choices(ex, cur) {
    const secN = Math.max(((ex && ex.sections) || []).length, cur.s || 0), out = [];
    for (const d of FIELDS) {
      if (!d.ders || d.toplam) out.push([d.f, d.toplam ? `Toplam ${d.ad.toLocaleLowerCase('tr-TR')}` : d.ad]);
      if (d.ders) for (let s = 1; s <= secN; s++) out.push([d.f + s, d.f === 'ders' ? `${fieldName({ f: 'ders', s }, ex)} cevapları` : fieldName({ f: d.f, s }, ex)]);
    }
    return out;
  }
  let fields = [];
  function write(focus) {
    layout.value = duzenText(fields); preset.value = ''; draw(); preview(); save();
    if (focus) { const b = $('ak-fields').querySelector(`[data-i="${focus[0]}"][data-a="${focus[1]}"]`); (b && !b.disabled ? b : $('ak-add')).focus(); }
  }
  function draw() {
    const ex = ctx.exam(), L = parseDuzen(layout.value), tb = $('ak-fields'), cols = columnsOf(L.fields, ex), sep = !!$('ak-ayrac').value;
    // anlaşılmayan satır varken tablo düzenlemeye kapanır: tablo metni yeniden yazıp o satırı silmesin
    const bad = L.errors.length > 0; fields = L.fields; tb.textContent = ''; $('ak-add').disabled = bad;
    fields.forEach((x, i) => {
      const tr = el('tr'), td = () => { const c = el('td'); tr.append(c); return c; }, name = fieldName(x, ex);
      const sel = el('select'); sel.setAttribute('aria-label', `${i + 1}. alan`); sel.disabled = bad; sel.dataset.i = i; sel.dataset.a = 'f';
      for (const [v, t] of choices(ex, x)) sel.add(new Option(t, v)); sel.value = x.f + (x.s || '');
      sel.addEventListener('change', () => {
        const m = /^(no0|[a-z]+)(\d*)$/.exec(sel.value), d = FIELDS.find((k) => k.f === m[1]);
        fields[i] = m[1] === 'sabit' ? { f: 'sabit', text: '' } : { f: m[1], w: d.w, ...(m[2] ? { s: +m[2] } : {}) }; write([i, 'f']);
      });
      td().append(sel);
      const w = el('input'); w.disabled = bad; w.dataset.i = i; w.dataset.a = 'w';
      if (x.f === 'sabit') { w.className = 'ak-text'; w.value = x.text; w.maxLength = 60; w.setAttribute('aria-label', `${i + 1}. alan: sabit metin`); w.placeholder = 'metin'; } else { w.type = 'number'; w.min = 1; w.max = 500; w.value = x.w || ''; w.placeholder = 'tümü'; w.setAttribute('aria-label', `${name}: genişlik`); }
      w.addEventListener('change', () => { if (x.f === 'sabit') fields[i].text = w.value.trim(); else fields[i].w = Math.max(0, Math.min(500, Math.round(+w.value) || 0)) || (/^(cevaplar|ders)$/.test(x.f) ? 0 : 1); write(); });
      td().append(w);
      const c = td(); c.className = 'n'; c.textContent = sep ? '–' : cols[i].to < cols[i].from ? '–' : cols[i].to === cols[i].from ? cols[i].from : `${cols[i].from}–${cols[i].to}`;
      const act = td(); act.className = 'ak-act';
      const btn = (a, t, lbl, off, fn) => { const b = el('button', t, 'kp-link'); b.type = 'button'; b.dataset.i = i; b.dataset.a = a; b.disabled = off || bad; b.setAttribute('aria-label', `${name}: ${lbl}`); b.addEventListener('click', fn); act.append(b); };
      const move = (k, a) => { [fields[i], fields[i + k]] = [fields[i + k], fields[i]]; write([i + k, a]); };
      btn('up', '↑', 'yukarı taşı', i === 0, () => move(-1, 'up')); btn('dn', '↓', 'aşağı taşı', i === fields.length - 1, () => move(1, 'dn'));
      btn('x', 'Sil', 'alanı sil', false, () => { fields.splice(i, 1); write([Math.min(i, fields.length - 1), 'x']); });
      tb.append(tr);
    });
  }
  $('ak-add').addEventListener('click', () => { fields.push({ f: 'bosluk', w: 1 }); write([fields.length - 1, 'f']); });

  /* ---------- kayıtlı düzenler ---------- */
  function fillPresets(sel = preset.value) {
    preset.textContent = ''; preset.add(new Option('Seçin…', ''));
    const grp = (l, items) => { if (!items.length) return; const g = el('optgroup'); g.label = l; for (const [t, v] of items) g.append(new Option(t, v)); preset.append(g); };
    grp('Kurumun düzenleri', duzenler.map((d) => [d.ad, `k:${d.ad}`])); grp('Hazır düzenler', EXPORT_PRESETS.map((p) => [p.ad, p.id]));
    preset.value = sel; if (preset.selectedIndex < 0) preset.value = '';
    $('ak-del').hidden = !preset.value.startsWith('k:'); $('ak-out').hidden = !duzenler.length;
  }
  const saveList = () => DB.put('ayar', { id: KAYIT, liste: duzenler });
  const addList = (list) => { for (const d of list) { const k = duzenler.findIndex((x) => same(x.ad, d.ad)); if (k >= 0) duzenler[k] = d; else duzenler.push(d); } duzenler.sort((a, b) => a.ad.localeCompare(b.ad, 'tr')); };
  preset.addEventListener('change', () => {
    const v = preset.value, k = duzenler.find((d) => `k:${d.ad}` === v), p = EXPORT_PRESETS.find((x) => x.id === v);
    if (k) { show(k); $('ak-ad').value = k.ad; } else if (p) { layout.value = p.duzen; draw(); preview(); $('ak-ad').value = ''; }
    $('ak-del').hidden = !k; $('ak-note').textContent = ''; if (k || p) save();
  });
  $('ak-save').addEventListener('click', async () => {
    showError($('kp-error'), null);
    const ad = $('ak-ad').value.trim(), L = parseDuzen(layout.value);
    if (!ad) { $('ak-note').textContent = 'Düzene bir ad yazın.'; $('ak-ad').focus(); return; }
    if (L.errors.length || !L.fields.length) { showError($('kp-error'), `Düzen kaydedilmedi. ${L.errors.join(' ') || 'Sütun düzeni boş.'}`); return; }
    const eski = duzenler.find((d) => same(d.ad, ad));
    if (eski && preset.value !== `k:${eski.ad}` && !window.confirm(`"${eski.ad}" adlı bir düzen var. Üzerine yazılsın mı?`)) return;
    try { addList([{ ad, duzen: layout.value, enc: $('rs-enc').value, ...opts() }]); await saveList(); await save(); fillPresets(`k:${ad}`); $('ak-note').textContent = `"${ad}" düzeni kaydedildi.`; } catch (err) { ctx.fail(err); }
  });
  $('ak-del').addEventListener('click', async () => {
    const d = duzenler.find((x) => `k:${x.ad}` === preset.value); if (!d || !window.confirm(`"${d.ad}" düzeni silinsin mi?`)) return;
    try { duzenler = duzenler.filter((x) => x !== d); await saveList(); fillPresets(''); $('ak-ad').value = ''; $('ak-note').textContent = `"${d.ad}" düzeni silindi.`; preset.focus(); } catch (err) { ctx.fail(err); }
  });
  $('ak-out').addEventListener('click', () => downloadBlob(new Blob([JSON.stringify({ tur: DOSYA, surum: 1, duzenler }, null, 1)], { type: 'application/json' }), 'aktarim-duzenleri.json'));
  $('ak-in').addEventListener('change', async () => {
    const f = $('ak-in').files[0]; $('ak-in').value = ''; if (!f) return; showError($('kp-error'), null);
    try {
      const list = readDuzenFile(await f.text()), var_ = list.filter((d) => duzenler.some((x) => same(x.ad, d.ad)));
      if (var_.length && !window.confirm(`Aynı adlı düzenler dosyadakiyle değişecek: ${var_.map((d) => d.ad).join(', ')}. Devam edilsin mi?`)) return;
      addList(list); await saveList(); fillPresets(`k:${list[0].ad}`); preset.dispatchEvent(new Event('change')); $('ak-note').textContent = `${list.length} düzen alındı.`;
    } catch (err) { console.error(err); showError($('kp-error'), err.message); }
  });

  /* ---------- FMT tanımından ya da örnek dosyadan ---------- */
  $('ak-fmt').addEventListener('change', async () => {
    const f = $('ak-fmt').files[0]; $('ak-fmt').value = ''; if (!f) return; showError($('kp-error'), null);
    try {
      const t = await dosyaMetni(f), def = fieldsFromDef(t), lines = t.split(/\r?\n/).filter((l) => l.trim()).slice(0, 200);
      // satırların çoğu "ad başlangıç uzunluk" ise tanım dosyasıdır; değilse satırlardan tahmin edilir
      const tanim = def.fields.length >= 2 && def.fields.length >= lines.length * 0.5;
      const src = tanim ? def.fields : guessFields(lines, (ctx.exam() || {}).n).map((x) => (x.kind === 'no' && lines.some((l) => l[x.start - 1] === '0') ? { ...x, sifirli: true } : x));
      if (!src.length) { showError($('kp-error'), 'Dosyadan sütun düzeni çıkarılamadı. Alanları tablodan ekleyin.'); return; }
      const r = duzenFromFields(src, ctx.exam());
      if (r.errors.length) { showError($('kp-error'), `Alan tanımı kullanılamadı. ${r.errors.join(' ')}`); return; }
      layout.value = duzenText(r.fields); $('ak-ayrac').value = ''; preset.value = ''; $('ak-del').hidden = true; draw(); preview(); await save();
      $('ak-note').textContent = [tanim ? `"${f.name}" tanımındaki ${src.length} alan alındı.` : `"${f.name}" satırlarından tahmin edildi: ${src.map((x) => x.name.toLocaleLowerCase('tr-TR')).join(', ')}. Ad ve şube gibi sütunlar tahmin edilmez, boşluk olarak bırakıldı; tablodan düzeltin.`, ...r.notes].join(' ');
    } catch (err) { ctx.fail(err); }
  });

  /* ---------- olaylar ve indirme ---------- */
  $('rs-fixed').addEventListener('click', () => { box.hidden = !box.hidden; $('rs-fixed').setAttribute('aria-expanded', String(!box.hidden)); if (!box.hidden) show(aktarim); });
  layout.addEventListener('input', () => { preset.value = ''; $('ak-del').hidden = true; draw(); preview(); });
  layout.addEventListener('change', save);
  for (const id of ['rs-enc', 'ak-ayrac', 'ak-bos', 'ak-cift', 'ak-ondalik', 'ak-ascii', 'ak-baslik']) $(id).addEventListener('change', () => { draw(); preview(); save(); });
  for (const ext of ['txt', 'dat']) $('rs-' + ext).addEventListener('click', async () => {
    showError($('kp-error'), null);
    const ex = ctx.exam(); if (!ex || !ctx.publishOk(ex)) return;
    const { L, r, rows } = preview(), bad = [...L.errors, ...r.errors];
    if (bad.length || !L.fields.length) { showError($('kp-error'), `Dosya hazırlanmadı. ${bad.join(' ') || 'Sütun düzeni boş.'}`); return; }
    if (!rows.length) { showError($('kp-error'), 'Bu sınav için sonuç yok.'); return; }
    await save();
    const text = [...(r.header ? [r.header] : []), ...r.lines].join('\r\n') + '\r\n', utf8 = $('rs-enc').value === 'utf8', sinif = $('rs-sinif').value;
    downloadBlob(new Blob([utf8 ? text : encode1254(text)], { type: 'text/plain' }), `sonuclar-${ctx.fileSafe(ex.ad)}${sinif ? '-' + ctx.fileSafe(sinif) : ''}.${ext}`);
    const nosuz = rows.filter((x) => x.eslesmedi).length;
    ctx.status(`${rows.length} satırlık ${ext.toUpperCase()} dosyası indirildi (${utf8 ? 'UTF-8' : 'Windows-1254'}).${nosuz ? ` ${nosuz} kâğıdın numarası okunamadığı için numara alanı boş bırakıldı.` : ''}`);
  });

  /* ---------- İçe aktar sekmesi: kayıtlı alan tanımları ---------- */
  let tanimlar = [];
  function fillTanim(sel = '') {
    const s = $('im-kayit'); s.textContent = ''; s.add(new Option('Seçin…', '')); for (const t of tanimlar) s.add(new Option(t.ad, t.ad));
    s.value = sel; if (s.selectedIndex < 0) s.value = ''; $('im-kayit-l').hidden = !tanimlar.length; $('im-del').hidden = !s.value;
  }
  $('im-kayit').addEventListener('change', () => { const t = tanimlar.find((x) => x.ad === $('im-kayit').value); $('im-del').hidden = !t; if (t) { $('im-def').value = t.tanim; $('im-ad').value = t.ad; $('im-def').dispatchEvent(new Event('input')); } });
  $('im-save').addEventListener('click', async () => {
    showError($('kp-error'), null); const ad = $('im-ad').value.trim(), tanim = $('im-def').value.trim();
    if (!ad) { showError($('kp-error'), 'Tanıma bir ad yazın.'); $('im-ad').focus(); return; }
    if (!fieldsFromDef(tanim).fields.length) { showError($('kp-error'), 'Alan tanımı boş; önce alanları yazın ya da dosyadan tahmin ettirin.'); return; }
    const eski = tanimlar.find((t) => same(t.ad, ad));
    if (eski && $('im-kayit').value !== eski.ad && !window.confirm(`"${eski.ad}" adlı bir tanım var. Üzerine yazılsın mı?`)) return;
    try { tanimlar = [...tanimlar.filter((t) => t !== eski), { ad, tanim }].sort((a, b) => a.ad.localeCompare(b.ad, 'tr')); await DB.put('ayar', { id: TANIM, liste: tanimlar }); fillTanim(ad); ctx.status(`"${ad}" tanımı kaydedildi.`); } catch (err) { ctx.fail(err); }
  });
  $('im-del').addEventListener('click', async () => {
    const ad = $('im-kayit').value; if (!ad || !window.confirm(`"${ad}" tanımı silinsin mi?`)) return;
    try { tanimlar = tanimlar.filter((t) => t.ad !== ad); await DB.put('ayar', { id: TANIM, liste: tanimlar }); fillTanim(); $('im-ad').value = ''; ctx.status(`"${ad}" tanımı silindi.`); } catch (err) { ctx.fail(err); }
  });

  return {
    /** Kayıtlı düzenleri depodan alır (açılışta ve yedekten dönüldüğünde). */
    async load() {
      aktarim = { id: 'aktarim', duzen: EXPORT_PRESETS[1].duzen, enc: '1254', ...OPTS, ...((await DB.get('ayar', 'aktarim')) || {}) };
      duzenler = (((await DB.get('ayar', KAYIT)) || {}).liste || []).map(cleanDuzen).filter(Boolean);
      tanimlar = (((await DB.get('ayar', TANIM)) || {}).liste || []).filter((t) => t && typeof t.ad === 'string' && typeof t.tanim === 'string');
      fillPresets(); fillTanim($('im-kayit').value);
    },
    /** Sonuç tablosu yenilendiğinde açık kutudaki ders adları ve önizleme güncellenir. */
    refresh() { if (!box.hidden) { draw(); preview(); } },
  };
}
