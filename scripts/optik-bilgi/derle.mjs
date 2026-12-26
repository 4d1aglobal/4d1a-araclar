// Optik okuma bilgi bankasını üretir: makaleler/<kisa-ad>.html → web/optik-okuma/bilgi/<kisa-ad>/index.html
// Ana sayfa ve test listesi de buradan çıkar; yapısal veri, site haritası ve llms.txt'yi sonda çağrılan seo.mjs yazar. Kullanım: node scripts/optik-bilgi/derle.mjs
import { readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = dirname(fileURLToPath(import.meta.url)), ROOT = join(DIR, '..', '..'), WEB = join(ROOT, 'web');
const OUT = join(WEB, 'optik-okuma', 'bilgi'), URL_ = 'https://araclar.4d1a.com/optik-okuma/bilgi/';
const KUME = JSON.parse(readFileSync(join(DIR, 'kumeler.json'), 'utf8'));

const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const duz = (s) => unesc(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').replace(/ ([.,;:?!)])/g, '$1').trim();

// ---------- kaynakları oku ----------
const hatalar = [];
function oku(slug) {
  const h = readFileSync(join(DIR, 'makaleler', `${slug}.html`), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const meta = (ad) => unesc(h.match(new RegExp(`<meta name="${ad}" content="([^"]*)"`))?.[1] || '');
  let govde = h.match(/<main>([\s\S]*)<\/main>/)?.[1] || '';
  const h1 = govde.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1].trim() || '';
  const lead = govde.match(/<p class="lead">([\s\S]*?)<\/p>/)?.[1].trim() || '';
  govde = govde.replace(/<h1[^>]*>[\s\S]*?<\/h1>/, '').replace(/<p class="lead">[\s\S]*?<\/p>/, '').trim();
  const m = { slug, h1, lead, govde, title: unesc(h.match(/<title>([\s\S]*?)<\/title>/)?.[1].trim() || ''), description: meta('description'), kume: meta('ob-kume'), kisa: meta('ob-kisa') || duz(h1),
    tarih: meta('ob-tarih') || '2026-12-26', guncelleme: meta('ob-guncelleme') || meta('ob-tarih') || '2026-12-26', ilgili: meta('ob-ilgili').split(',').map((x) => x.trim()).filter(Boolean) };
  for (const k of ['h1', 'lead', 'govde', 'title', 'description']) if (!m[k]) hatalar.push(`${slug}: ${k} yok`);
  if (!KUME[m.kume]) hatalar.push(`${slug}: ob-kume geçersiz (${m.kume})`);
  return m;
}
const sira = Object.keys(KUME);
const list = readdirSync(join(DIR, 'makaleler')).filter((f) => f.endsWith('.html')).map((f) => oku(f.slice(0, -5)))
  .sort((a, b) => sira.indexOf(a.kume) - sira.indexOf(b.kume) || a.kisa.localeCompare(b.kisa, 'tr'));
if (hatalar.length) { console.error(hatalar.join('\n')); process.exit(1); }
const var_ = new Map(list.map((m) => [m.slug, m]));

// ---------- ortak düzen: sitenin rehber sayfasıyla aynı üst ve alt bölüm ----------
const tpl = readFileSync(join(WEB, 'rehber', 'kdv-hesaplama-nasil-yapilir', 'index.html'), 'utf8');
const TOPBAR = tpl.match(/  <div class="ba-topbar">[\s\S]*?<\/div><\/div><\/div>\n/)[0];
const HEADER = tpl.match(/  <header class="ba-header">[\s\S]*?<\/header>\n/)[0]
  .replace('<a href="../../">Tüm Araçlar</a>', '<a href="../../">Tüm Araçlar</a><a class="ob-nav" href="../../optik-okuma/bilgi/">Optik Okuma Bilgi Bankası</a>');
const FOOTER = tpl.slice(tpl.indexOf('  <footer class="ba-footer">'), tpl.indexOf('  <script src="../../assets/js/ads.js"'));
// bu sayfalarda reklam yok; ads.js yüklenmez
const SCRIPTS = tpl.slice(tpl.indexOf('  <script src="../../assets/js/ads.js"')).replace(/ *<script src="[^"]*ads\.js"[^>]*><\/script>\n/, '');
const kok = (s, up) => s.replaceAll('../../', up);

function sayfa({ title, description, canonical, yayin, up, css, icerik }) {
  return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <script>document.documentElement.classList.add('ba-js');if(document.visibilityState!=='hidden')document.documentElement.classList.add('ba-in')</script>
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="canonical" href="${canonical}">
  <link rel="icon" href="${up}assets/img/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="${up}assets/css/ba.css">
  <link rel="stylesheet" href="${css}">
  <link rel="manifest" href="${up}manifest.webmanifest">
  <meta name="theme-color" content="#1e3a8a">
${yayin ? `  <script type="application/ld+json">{"datePublished":"${yayin}"}</script>
` : ''}</head>
<body>
${kok(TOPBAR, up)}${kok(HEADER, up)}  <main>
${icerik}
  </main>

${kok(FOOTER, up)}${kok(SCRIPTS, up)}`;
}

const program = (href) => `    <aside class="ob-program" aria-label="Program">
      <strong>4D1A Optik Okuma programı</strong>
      <p>Dershane, kurs ve okullar için hazırlanan program cevap kâğıtlarını kendi bilgisayarınızda okur; kâğıt görüntüleri dışarı gönderilmez. Güncel durumu ve kullanımı program sayfasında bulabilirsiniz.</p>
      <a class="ob-dugme" href="${href}">Program sayfasına git</a>
    </aside>`;

// ---------- makale ----------
function makale(m) {
  let g = m.govde, no = 0;
  // yayında olmayan kardeş yazıya bağlantı verilmez; metin düz kalır
  g = g.replace(/<a\b[^>]*href="\.\.\/([a-z0-9-]+)\/?(#[^"]*)?"[^>]*>([\s\S]*?)<\/a>/g, (t, s, d, metin) => (var_.has(s) ? `<a href="../${s}/${d || ''}">${metin}</a>` : metin));
  g = g.replace(/(?:<details[^>]*>[\s\S]*?<\/details>\s*)+/g, (t) => `<div class="ba-faq">\n${t.trim()}\n</div>\n`);
  // ilgili yazıları düzen ekler; yazıdaki aynı satır iki kez görünmesin
  g = g.replace(/<p>(?:<strong>)?İlgili yazı(?:lar)?:[\s\S]*?<\/p>\s*/g, '');
  const basliklar = [];
  g = g.replace(/<h2([^>]*)>([\s\S]*?)<\/h2>/g, (t, oz, ic) => {
    const ad = duz(ic); if (/^kısa cevap$/i.test(ad)) return t;
    // yazarın verdiği kimlik bağlantı hedefi olabilir, korunur
    let id = /^s[ıi]k(ça)? sorulan/i.test(ad) ? 'sss' : oz.match(/id="([^"]+)"/)?.[1];
    while (!id || (id !== 'sss' && basliklar.some(([x]) => x === id))) id = `b${++no}`;
    basliklar.push([id, ad]); return `<h2 id="${id}">${ic}</h2>`;
  });
  const kelime = duz(m.lead + ' ' + g.replace(/<svg[\s\S]*?<\/svg>/g, '')).split(' ').length;
  const kume = KUME[m.kume];
  // ilgili yazılar: yazarın seçtikleri, aynı küme, sonra listede yakın duranlar
  const yer = list.indexOf(m), yakin = list.filter((o) => o !== m).sort((a, b) => Math.abs(list.indexOf(a) - yer) - Math.abs(list.indexOf(b) - yer));
  const ilgili = [...new Set([...m.ilgili.map((s) => var_.get(s)).filter(Boolean), ...yakin.filter((o) => o.kume === m.kume), ...yakin])].filter((o) => o !== m).slice(0, 6);
  const kisaBolum = g.match(/^\s*<section class="bb-kisa"[^>]*>[\s\S]*?<\/section>/)?.[0] || '';
  const toc = basliklar.length > 2 ? `    <nav class="bb-toc" aria-labelledby="h-toc"><h2 id="h-toc">Bu sayfada</h2><ol>\n${basliklar.map(([id, ad]) => `      <li><a href="#${id}">${esc(ad)}</a></li>`).join('\n')}\n    </ol></nav>\n` : '';
  const icerik = `    <section class="ba-hero"><div class="ba-container ba-narrow"><ol class="ba-crumb" aria-label="Konum"><li><a href="../../../">Araçlar</a></li><li><a href="../../">Optik Okuma</a></li><li><a href="../">Bilgi Bankası</a></li><li><a href="../#${m.kume}">${esc(kume.ad)}</a></li></ol><h1>${m.h1}</h1><p class="lead">${m.lead}</p><p class="bb-meta">Güncelleme: <time datetime="${m.guncelleme}">${m.guncelleme.split('-').reverse().join('.')}</time> · ${Math.max(2, Math.round(kelime / 200))} dk okuma</p></div></section>
    <div class="ba-container ba-narrow">
    ${kisaBolum.trim()}
${toc}    <article class="ba-content">
${g.slice(kisaBolum ? g.indexOf(kisaBolum) + kisaBolum.length : 0).trim()}
    </article>
${program('../../')}
${ilgili.length ? `    <section aria-labelledby="h-ilgili">
      <h2 id="h-ilgili">İlgili yazılar</h2>
      <ul class="bb-cards">
${ilgili.map((o) => `        <li><a href="../${o.slug}/"><strong>${esc(o.kisa)}</strong><span>${esc(o.description)}</span></a></li>`).join('\n')}
      </ul>
      <p><a href="../">Bilgi bankasının tamamı</a></p>
    </section>\n` : ''}    </div>`;
  return sayfa({ title: m.title, description: m.description, canonical: `${URL_}${m.slug}/`, yayin: m.tarih, up: '../../../', css: '../bilgi.css', icerik });
}

// ---------- ana sayfa ----------
function anaSayfa() {
  const title = 'Optik Okuma Bilgi Bankası: Form, Tarama, Net ve Analiz', dolu = sira.filter((k) => list.some((m) => m.kume === k));
  const description = 'Optik okuma nasıl çalışır, optik form nasıl hazırlanır, hangi tarayıcı seçilir, net nasıl hesaplanır? Dershane, kurs ve okullar için sade rehberler.';
  const icerik = `    <section class="ba-hero"><div class="ba-container ba-narrow"><ol class="ba-crumb" aria-label="Konum"><li><a href="../../">Araçlar</a></li><li><a href="../">Optik Okuma</a></li><li>Bilgi Bankası</li></ol><h1>Optik Okuma Bilgi Bankası</h1><p class="lead">Optik okuma, işaretlenmiş cevap kâğıtlarının taranıp bilgisayarda otomatik değerlendirilmesidir. Burada form hazırlamaktan taramaya, net hesabından sonuç analizine ve öğrenci verisinin korunmasına kadar bir sınavın bütün adımlarını dershane, kurs ve okullar için sade bir dille bulursunuz.</p></div></section>
    <div class="ba-container ba-narrow">
    <nav class="bb-toc" aria-labelledby="h-konu"><h2 id="h-konu">Konular</h2><ol>
${dolu.map((k) => `      <li><a href="#${k}">${esc(KUME[k].ad)}</a> (${list.filter((m) => m.kume === k).length})</li>`).join('\n')}
    </ol></nav>
${dolu.map((k) => `    <section aria-labelledby="${k}">
      <h2 id="${k}">${esc(KUME[k].ad)}</h2>
      <p class="bb-alt">${esc(KUME[k].alt)}</p>
      <ul class="bb-cards">
${list.filter((m) => m.kume === k).map((m) => `        <li><a href="${m.slug}/"><strong>${esc(m.kisa)}</strong><span>${esc(m.description)}</span></a></li>`).join('\n')}
      </ul>
    </section>`).join('\n')}
${program('../')}
    <section class="ba-content" aria-labelledby="h-nasil">
      <h2 id="h-nasil">Bu yazılar nasıl hazırlanıyor?</h2>
      <p>Her yazı önce soruya kısa ve doğrudan bir cevap verir, ardından adımları, örnekleri ve sık yapılan hataları anlatır. Sınav kuralları ve mevzuat için resmî kaynaklar gösterilir; kurallar değişebildiğinden karar vermeden önce ilgili kurumun güncel duyurusuna bakın. Gördüğünüz hatayı <a href="mailto:bilgi@4d1a.com">bilgi@4d1a.com</a> adresine yazabilirsiniz.</p>
      <p>Maaş, vergi, sağlık ve günlük hesaplar gibi öteki konular için <a href="../../bilgi-bankasi/">genel Bilgi Bankası</a> sayfasına geçebilirsiniz.</p>
    </section>
    </div>`;
  return sayfa({ title, description, canonical: URL_, up: '../../', css: 'bilgi.css', icerik });
}

// ---------- yaz ----------
mkdirSync(OUT, { recursive: true });
for (const d of readdirSync(OUT, { withFileTypes: true })) if (d.isDirectory() && !var_.has(d.name)) rmSync(join(OUT, d.name), { recursive: true });
for (const m of list) { mkdirSync(join(OUT, m.slug), { recursive: true }); writeFileSync(join(OUT, m.slug, 'index.html'), makale(m)); }
writeFileSync(join(OUT, 'index.html'), anaSayfa());

writeFileSync(join(ROOT, 'tests', 'optik-bilgi.json'), JSON.stringify(list.map((m) => m.slug)) + '\n');
console.log(`${list.length} yazı üretildi.`);
// yapısal veri, paylaşım etiketleri, site haritası, llms.txt ve kural denetimi
process.exitCode = spawnSync(process.execPath, [join(DIR, 'seo.mjs')], { stdio: 'inherit' }).status ?? 1;
