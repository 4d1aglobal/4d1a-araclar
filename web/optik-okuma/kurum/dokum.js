// Sonuçlar → "Döküm": öğrencinin her sorudaki işareti, anahtar ve sonucu (itiraz ve veli görüşmesi için).
// Saklanmışsa taranan kâğıdın görüntüsü de gösterilir. Hepsi bu bilgisayarda; yazdırma tarayıcının kendi penceresiyle.
import { bubble, geom, project } from '../logic.js';
const LET = 'ABCDE';
export const SHRINK_W = 1100;
const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Soru soru döküm: [{ q, ders, kazanim, isaret, anahtar, sonuc }] (q 1'den, kâğıttaki sırayla). */
export function breakdown(ex, x) {
  const secs = ex.sections || [], key = x.key || '', ans = x.answers || '', sira = ex.sira && x.booklet && ex.sira[x.booklet];
  const out = [];
  for (let i = 0; i < ex.n; i++) {
    const a = ans[i] || ' ', k = key[i] || ' ', sec = secs.find((s) => i + 1 >= s.from && i + 1 <= s.to);
    const orig = sira ? sira.q[i] : !ex.booklet || x.booklet === 'A' ? i : -1, // elle anahtarlı kitapçıkta A'daki karşılığı bilinmez
      kaz = (ex.kazanim || [])[orig] || '';
    const sonuc = k === '-' ? 'İptal' : !LET.includes(k) ? '–' : a === ' ' ? 'Boş' : a === '*' ? 'Geçersiz' : a === k ? 'Doğru' : 'Yanlış';
    out.push({ q: i + 1, ders: sec ? sec.name : '', kazanim: kaz, isaret: a === ' ' ? '' : a === '*' ? 'çift' : a, anahtar: k === '-' ? 'iptal' : k.trim(), sonuc });
  }
  return out;
}

/** Sonuç tablosu yatay kaydırılsa da satırın altında açılan kutu görünen alanda kalır. */
export function pinDetail(td, tr) {
  const box = el('div', null, 'kp-pin'), view = tr.closest('.kp-tablewrap');
  box.append(...td.childNodes); td.append(box);
  if (view) { const fit = () => { if (!box.isConnected && box.dataset.on) { window.removeEventListener('resize', fit); return; } box.style.width = `${view.clientWidth - 18}px`; }; fit(); window.addEventListener('resize', fit); requestAnimationFrame(() => { box.dataset.on = '1'; }); }
}

/** Sonuç satırının altına dökümü açar/kapatır. opts: { onDeleteImage } */
export function toggleBreakdown(ex, x, tr, span, opts = {}) {
  const next = tr.nextElementSibling;
  if (next && next.classList.contains('kp-dokum')) { next.remove(); return; }
  const row = el('tr'), td = el('td'); row.className = 'kp-edit kp-dokum'; td.colSpan = span;
  const rows = breakdown(ex, x), cnt = (s) => rows.filter((r) => r.sonuc === s).length;
  const title = `${x.ad || 'Öğrenci'} (${x.no})${x.booklet ? ` · ${x.booklet} kitapçığı` : ''}`;
  td.append(el('p', `${title}: ${cnt('Doğru')} doğru, ${cnt('Yanlış')} yanlış, ${cnt('Boş')} boş${cnt('Geçersiz') ? `, ${cnt('Geçersiz')} geçersiz (çift işaret)` : ''}${cnt('İptal') ? `, ${cnt('İptal')} iptal` : ''}.`, 'kp-muted'));
  const wrap = el('div', null, `kp-dokum-wrap${x.gorsel instanceof Blob ? '' : ' kp-dokum-tek'}`);
  const tw = el('div', null, 'kp-tablewrap'), t = el('table', null, 'kp-table kp-dokum-table'), th = el('thead'), hr = el('tr');
  const hasK = rows.some((r) => r.kazanim), hasD = rows.some((r) => r.ders);
  for (const c of ['Soru', ...(hasD ? ['Ders'] : []), ...(hasK ? ['Kazanım'] : []), 'İşaret', 'Anahtar', 'Sonuç']) hr.append(el('th', c));
  th.append(hr); t.append(th);
  const tb = el('tbody');
  for (const r of rows) {
    const tr2 = el('tr');
    for (const v of [r.q, ...(hasD ? [r.ders] : []), ...(hasK ? [r.kazanim] : []), r.isaret, r.anahtar]) tr2.append(el('td', String(v)));
    if (hasK) tr2.cells[hasD ? 2 : 1].className = 'kp-kaz';
    tr2.append(el('td', r.sonuc, r.sonuc === 'Yanlış' || r.sonuc === 'Geçersiz' ? 'kp-flag' : ''));
    tb.append(tr2);
  }
  t.append(tb); tw.append(t); wrap.append(tw);
  let url = null;
  if (x.gorsel instanceof Blob) {
    url = URL.createObjectURL(x.gorsel);
    const fig = el('figure', null, 'kp-dokum-img'), img = el('img'); img.src = url; img.alt = `${title}: taranan kâğıt`;
    const cap = el('figcaption', 'Taranan kâğıt (bu bilgisayarda saklanan görüntü)');
    fig.append(img, cap);
    wrap.append(fig);
    // okuma geometrisi saklanmışsa sonuç kâğıdın üstüne çizilir
    if (x.gorselGeo && x.gorselGeo.H && x.key) {
      const raw = new Image(); raw.src = url;
      raw.decode().then(() => {
        const cv = annotate(raw, x.gorselGeo, x.answers || '', x.key);
        img.src = url = cv.toDataURL('image/jpeg', 0.85); img.dataset.isaretli = '1';
        img.alt = `${title}: taranan kâğıt, doğru işaretler yeşil, yanlışlar kırmızı, kaçırılan doğru şık kesik yeşil halkayla`;
        cap.textContent = 'Taranan kâğıt: yeşil doğru, kırmızı yanlış, kesik yeşil halka doğru şık (bu bilgisayarda saklanan görüntü)';
      }).catch(() => { /* görüntü çözülemezse işaretsiz kalır */ });
    }
  } else wrap.append(el('p', 'Bu kâğıdın görüntüsü saklanmamış. Okuma sekmesinde "Kâğıt görüntüsünü itiraz için sakla" açıkken okunan kâğıtların görüntüsü burada görünür.', 'kp-muted'));
  td.append(wrap);
  const acts = el('div', null, 'ba-actions'), pr = el('button', 'Dökümü yazdır', 'ba-btn');
  pr.type = 'button';
  pr.addEventListener('click', () => printBreakdown(ex, title, rows, hasD, hasK, url));
  acts.append(pr);
  if (url && opts.onDeleteImage) {
    const del = el('button', 'Görüntüyü sil', 'ba-btn'); del.type = 'button';
    del.addEventListener('click', async () => { await opts.onDeleteImage(); row.remove(); });
    acts.append(del);
  }
  td.append(acts); pinDetail(td, tr); row.append(td); tr.after(row);
}

/** Dökümü gizli bir çerçevede yazdırır (yeni pencere açılmaz, ağa gidilmez). */
function printBreakdown(ex, title, rows, hasD, hasK, url) {
  const head = ['Soru', ...(hasD ? ['Ders'] : []), ...(hasK ? ['Kazanım'] : []), 'İşaret', 'Anahtar', 'Sonuç'];
  const body = rows.map((r) => `<tr${r.sonuc === 'Yanlış' ? ' class="y"' : ''}>${[r.q, ...(hasD ? [r.ders] : []), ...(hasK ? [r.kazanim] : []), r.isaret, r.anahtar, r.sonuc].map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('');
  const html = `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    body{font:11px/1.35 Arial,sans-serif;margin:16mm;color:#111}h1{font-size:15px;margin:0 0 2px}p{margin:0 0 10px;color:#444}
    table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:2px 5px;text-align:left}th{background:#eee}tr.y td{background:#fdecea}
    img{max-width:100%;page-break-before:always;display:block;margin-top:10px}</style></head><body>
    <h1>${esc(ex.ad)}: cevap dökümü</h1><p>${esc(title)}</p><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>
    ${url ? `<img src="${url}" alt="Taranan kâğıt">` : ''}</body></html>`;
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  f.setAttribute('aria-hidden', 'true');
  document.body.append(f);
  f.addEventListener('load', () => { setTimeout(() => { try { f.contentWindow.print(); } finally { setTimeout(() => f.remove(), 60_000); } }, 150); }, { once: true });
  f.srcdoc = html;
}

/**
 * Saklanan görüntünün üstüne işaret çizebilmek için okuma geometrisi: küçültülmüş görüntüye göre ölçeklenmiş
 * dönüşüm (H), soru/şık sayısı ve ince hizalama kaymaları. Kişisel bilgi içermez.
 */
export function sheetGeo(s) {
  if (!s || !s.H || !s.w) return null;
  const k = Math.min(1, SHRINK_W / s.w), H = s.H.map((v, i) => (i < 6 ? v * k : v));
  const o = (s.answers || []).map((a) => a.o || null);
  return { H, n: s.n, choices: s.choices, o: o.some(Boolean) ? o : null };
}
/**
 * Görüntünün üstüne sonucu çizer: doğru işaret yeşil, yanlış işaret kırmızı, doğru şık (yanlış ya da boşsa)
 * yeşil kesik halka, iptal soru gri. Döner: kanvas. key: öğrencinin anahtarı (birden çok doğru dahil).
 */
export function annotate(img, geo, answers, key) {
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0);
  const G = geom(geo.n), lw = Math.max(2, c.width / 450);
  const at = (q, k) => { const b = bubble(q, k, geo.n), o = geo.o && geo.o[q]; return project(geo.H, b[0] + (o ? o[0] : 0), b[1] + (o ? o[1] : 0)); };
  const rad = (q) => { const p = at(q, 0), b = bubble(q, 0, geo.n), p2 = project(geo.H, b[0] + G.r + 0.6, b[1]); return Math.hypot(p2[0] - p[0], p2[1] - p[1]); };
  const ring = (q, k, col, dash) => { const p = at(q, k); x.strokeStyle = col; x.lineWidth = lw; x.setLineDash(dash ? [lw * 1.6, lw * 1.2] : []); x.beginPath(); x.arc(p[0], p[1], rad(q), 0, Math.PI * 2); x.stroke(); };
  for (let q = 0; q < geo.n; q++) {
    const a = answers[q] || ' ', k = key[q] || ' ', ki = LET.indexOf(k), ai = LET.indexOf(a);
    if (k === '-') { if (ai >= 0) ring(q, ai, '#8a8a8a'); continue; }
    if (ki < 0 || ki >= geo.choices) continue;
    if (ai === ki) ring(q, ai, '#1f9d55');
    else { if (ai >= 0 && ai < geo.choices) ring(q, ai, '#d93025'); ring(q, ki, '#1f9d55', true); }
  }
  x.setLineDash([]);
  return c;
}

/** Taranan kâğıdı itiraz için küçültülmüş JPEG olarak hazırlar (genişlik en çok 1100 px). */
export async function shrinkImage(src) {
  const img = new Image(); img.src = src; await img.decode();
  const s = Math.min(1, SHRINK_W / img.naturalWidth), c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.72));
}
