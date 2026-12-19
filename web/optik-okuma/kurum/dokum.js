// Sonuçlar → "Döküm": öğrencinin her sorudaki işareti, anahtar ve sonucu (itiraz ve veli görüşmesi için).
// Saklanmışsa taranan kâğıdın görüntüsü de gösterilir. Hepsi bu bilgisayarda; yazdırma tarayıcının kendi penceresiyle.
const LET = 'ABCDE';
const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Soru soru döküm: [{ q, ders, kazanim, isaret, anahtar, sonuc }] (q 1'den, kâğıttaki sırayla). */
export function breakdown(ex, x) {
  const secs = ex.sections || [], key = x.key || '', ans = x.answers || '', sira = ex.sira && x.booklet && ex.sira[x.booklet];
  const out = [];
  for (let i = 0; i < ex.n; i++) {
    const a = ans[i] || ' ', k = key[i] || ' ', sec = secs.find((s) => i + 1 >= s.from && i + 1 <= s.to);
    const orig = sira ? sira.q[i] : i, kaz = (ex.kazanim || [])[orig] || '';
    const sonuc = k === '-' ? 'İptal' : !LET.includes(k) ? '–' : a === ' ' ? 'Boş' : a === '*' ? 'Geçersiz' : a === k ? 'Doğru' : 'Yanlış';
    out.push({ q: i + 1, ders: sec ? sec.name : '', kazanim: kaz, isaret: a === ' ' ? '' : a === '*' ? 'çift' : a, anahtar: k === '-' ? 'iptal' : k.trim(), sonuc });
  }
  return out;
}

/** Sonuç satırının altına dökümü açar/kapatır. opts: { onDeleteImage } */
export function toggleBreakdown(ex, x, tr, span, opts = {}) {
  const next = tr.nextElementSibling;
  if (next && next.classList.contains('kp-dokum')) { next.remove(); return; }
  const row = el('tr'), td = el('td'); row.className = 'kp-edit kp-dokum'; td.colSpan = span;
  const rows = breakdown(ex, x), cnt = (s) => rows.filter((r) => r.sonuc === s).length;
  const title = `${x.ad || 'Öğrenci'} (${x.no})${x.booklet ? ` · ${x.booklet} kitapçığı` : ''}`;
  td.append(el('p', `${title}: ${cnt('Doğru')} doğru, ${cnt('Yanlış')} yanlış, ${cnt('Boş')} boş${cnt('Geçersiz') ? `, ${cnt('Geçersiz')} geçersiz (çift işaret)` : ''}${cnt('İptal') ? `, ${cnt('İptal')} iptal` : ''}.`, 'kp-muted'));
  const wrap = el('div', null, 'kp-dokum-wrap');
  const tw = el('div', null, 'kp-tablewrap'), t = el('table', null, 'kp-table kp-dokum-table'), th = el('thead'), hr = el('tr');
  const hasK = rows.some((r) => r.kazanim), hasD = rows.some((r) => r.ders);
  for (const c of ['Soru', ...(hasD ? ['Ders'] : []), ...(hasK ? ['Kazanım'] : []), 'İşaret', 'Anahtar', 'Sonuç']) hr.append(el('th', c));
  th.append(hr); t.append(th);
  const tb = el('tbody');
  for (const r of rows) {
    const tr2 = el('tr');
    for (const v of [r.q, ...(hasD ? [r.ders] : []), ...(hasK ? [r.kazanim] : []), r.isaret, r.anahtar]) tr2.append(el('td', String(v)));
    tr2.append(el('td', r.sonuc, r.sonuc === 'Yanlış' || r.sonuc === 'Geçersiz' ? 'kp-flag' : ''));
    tb.append(tr2);
  }
  t.append(tb); tw.append(t); wrap.append(tw);
  let url = null;
  if (x.gorsel instanceof Blob) {
    url = URL.createObjectURL(x.gorsel);
    const fig = el('figure', null, 'kp-dokum-img'), img = el('img'); img.src = url; img.alt = `${title}: taranan kâğıt`;
    fig.append(img, el('figcaption', 'Taranan kâğıt (bu bilgisayarda saklanan görüntü)'));
    wrap.append(fig);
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
  td.append(acts); row.append(td); tr.after(row);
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

/** Taranan kâğıdı itiraz için küçültülmüş JPEG olarak hazırlar (genişlik en çok 1100 px). */
export async function shrinkImage(src) {
  const img = new Image(); img.src = src; await img.decode();
  const s = Math.min(1, 1100 / img.naturalWidth), c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.72));
}
