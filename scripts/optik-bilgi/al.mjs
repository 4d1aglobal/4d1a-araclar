// Tam sayfa olarak yazılmış bir makaleyi ortak düzene uyan kaynağa çevirir (makaleler/<kisa-ad>.html).
// Menü, konum satırı, içindekiler, reklam, betik ve ilgili yazılar atılır; metin olduğu gibi kalır.
// Kullanım: node scripts/optik-bilgi/al.mjs <sayfa.html> <kisa-ad> [kume] [listede görünecek kısa başlık]
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || '@playwright/test');

const [dosya, slug, kume = '', kisa = ''] = process.argv.slice(2);
if (!dosya || !/^[a-z0-9-]+$/.test(slug || '')) { console.error('Kullanım: node scripts/optik-bilgi/al.mjs <sayfa.html> <kisa-ad> [kume] [kısa başlık]'); process.exit(1); }
const b = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
const p = await b.newPage();
const s = await p.evaluate((html) => {
  const d = new DOMParser().parseFromString(html, 'text/html'), meta = (ad) => d.querySelector(`meta[name="${ad}"]`)?.content.trim() || '';
  const kok = d.querySelector('main') || d.body, metin = (e) => e.textContent.replace(/\s+/g, ' ').trim();
  const tarih = kok.querySelector('time[datetime]')?.getAttribute('datetime') || '';
  const h1 = kok.querySelector('h1'), lead = kok.querySelector('.lead') || h1?.parentElement.querySelector('p') || kok.querySelector('p');
  const ust = { h1: h1?.innerHTML.trim() || '', lead: lead?.innerHTML.trim() || '' };
  const uyari = [];
  kok.querySelectorAll('.ba-crumb,.bb-meta,.bb-toc,.ba-ad,.ba-badges,nav,script,style,header:not(:has(h2)),footer,.rh-tools,.bb-cards,.ba-related,.ob-program').forEach((e) => { if (!e.contains(h1)) e.remove(); });
  h1?.remove(); lead?.remove();
  // boşalan "ilgili yazılar" başlıkları
  for (const h of kok.querySelectorAll('h2,h3')) if (/^(ilgili|bu konuda|devam|bunlara da)/i.test(metin(h))) { const n = h.nextElementSibling; if (!n || /^H[1-3]$/.test(n.tagName)) h.remove(); else uyari.push(`elle bak: "${metin(h)}"`); }
  const KALAN = /^(bb-kisa|bb-fig|bb-src|bb-alt|bb-adim|ba-steps|rh-note|rh-table|rh-table-wrap|rh-formula)$/;
  const ESLE = { 'ba-note': 'rh-note', 'note': 'rh-note', 'uyari': 'rh-note' };
  for (const e of [...kok.querySelectorAll('*')]) {
    if (e.closest('svg')) continue;
    const c = [...e.classList].map((x) => ESLE[x] || x).filter((x) => KALAN.test(x));
    if (c.length) e.className = c.join(' '); else e.removeAttribute('class');
    e.removeAttribute('style'); if (e.tagName !== 'FIGURE' && !e.closest('figure')) { e.removeAttribute('aria-labelledby'); if (/^H[23]$/.test(e.tagName)) e.removeAttribute('id'); }
  }
  // sınıfsız sarmalayıcıları aç
  for (let n = 1; n;) { n = 0; for (const e of kok.querySelectorAll('div:not([class]),section:not([class]),article:not([class])')) if (!e.closest('figure,svg')) { e.replaceWith(...e.childNodes); n++; } }
  for (const t of kok.querySelectorAll('table')) { t.className = 'rh-table'; if (!t.closest('.rh-table-wrap')) { const w = d.createElement('div'); w.className = 'rh-table-wrap'; t.replaceWith(w); w.append(t); } }
  for (const f of kok.querySelectorAll('figure')) f.classList.add('bb-fig');
  for (const e of kok.querySelectorAll('p,div,ul')) if (!e.childElementCount && !metin(e)) e.remove();
  const k = kok.querySelector('.bb-kisa'); if (k) kok.prepend(k);
  return { ...ust, title: d.title.trim().replace(/\s*[|–-]\s*4D1A.*$/, ''), description: meta('description'), kume: meta('ob-kume'), kisa: meta('ob-kisa'), ilgili: meta('ob-ilgili'), tarih, uyari, govde: kok.innerHTML.replace(/\n\s*\n+/g, '\n').trim() };
}, readFileSync(dosya, 'utf8'));
await b.close();
const esc = (x) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const m = (ad, v) => (v ? `  <meta name="${ad}" content="${esc(v)}">\n` : '');
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), 'makaleler', `${slug}.html`), `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8">
  <title>${esc(s.title)}</title>
${m('description', s.description)}${m('ob-kume', kume || s.kume)}${m('ob-kisa', kisa || s.kisa)}${m('ob-ilgili', s.ilgili)}${m('ob-tarih', /^\d{4}-\d\d-\d\d$/.test(s.tarih) ? s.tarih : '')}</head>
<body>
<main>
<h1>${s.h1}</h1>
<p class="lead">${s.lead}</p>
${s.govde}
</main>
</body>
</html>
`);
console.log(`${slug}: ${s.govde.length} karakter${s.uyari.length ? ' · ' + s.uyari.join(' · ') : ''}`);
