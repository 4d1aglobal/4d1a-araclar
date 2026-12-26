// scripts/optik-bilgi/seo.mjs denetimi: geçici bir site kopyasında yapısal veri, site haritası ve llms.txt.
//   node --test tests/optik-bilgi-seo.node.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const betik = new URL('../scripts/optik-bilgi/seo.mjs', import.meta.url).pathname;
const URL_KOK = 'https://araclar.4d1a.com/optik-okuma/bilgi/';
const lead = 'Optik form, cevapların yuvarlaklar doldurularak işaretlendiği kâğıttır. ' + 'Tarayıcıdan geçen kâğıttaki dolu yuvarlaklar bulunur ve cevap anahtarıyla karşılaştırılır. '.repeat(3);
const cevap = 'Bu soruya verilen cevap tek başına okunduğunda anlaşılan ve on beş sözcükten uzun olan <strong>düz</strong> bir cümledir.';
const kafa = (ad, baslik) => `<!doctype html><html lang="tr"><head><title>${baslik}</title>
  <meta name="description" content="${baslik}: ${'açıklama metni '.repeat(8)}">
  <link rel="canonical" href="${URL_KOK}${ad ? ad + '/' : ''}">
</head>`;
const makale = (ad, baslik, ek = '') => `${kafa(ad, baslik)}<body><main><ol class="ba-crumb" aria-label="Konum"><li><a href="../../../">Araçlar</a></li><li><a href="../../">Optik Okuma</a></li><li><a href="../">Bilgi Bankası</a></li></ol>
<h1>${baslik} &amp; "örnek"</h1><p class="lead">${lead}</p><p class="bb-meta"><time datetime="2026-12-26">26 Aralık 2026</time></p>
<section class="bb-kisa"><h2>Kısa cevap</h2><ul><li>Bir</li><li>İki</li><li>Üç</li></ul></section>${ek}
<ol class="bb-adim" data-ad="Form doldurma"><li><strong>Kalem.</strong> Kurşun kalem alın.</li><li><strong>Doldurma.</strong> Yuvarlağı doldurun.</li></ol>
<div class="ba-faq">${[1, 2, 3, 4].map((i) => `<details><summary>Soru ${i}?</summary><p>${cevap}</p></details>`).join('')}</div></main></body></html>`;

function kur(sayfalar) {
  const web = mkdtempSync(join(tmpdir(), 'optik-bilgi-')), yaz = (p, s) => { mkdirSync(join(web, p), { recursive: true }); writeFileSync(join(web, p, 'index.html'), s); };
  yaz('', ''); yaz('optik-okuma', '');
  writeFileSync(join(web, 'sitemap.xml'), '<urlset>\n  <url><loc>https://araclar.4d1a.com/</loc></url>\n</urlset>\n');
  for (const [ad, s] of Object.entries(sayfalar)) yaz(join('optik-okuma/bilgi', ad), s);
  const calistir = (...a) => { try { return { kod: 0, cikti: execFileSync('node', [betik, ...a], { env: { ...process.env, OPTIK_BILGI_WEB: web }, encoding: 'utf8' }) }; } catch (e) { return { kod: e.status, cikti: e.stdout }; } };
  return { calistir, oku: (p) => readFileSync(join(web, p), 'utf8'), sil: () => rmSync(web, { recursive: true }) };
}
const anaSayfa = `${kafa('', 'Optik Okuma Bilgi Bankası makaleleri')}<body><main><ol class="ba-crumb"><li><a href="../../">Araçlar</a></li></ol><h1>Optik Okuma Bilgi Bankası</h1></main></body></html>`;

test('görünen sayfadan yapısal veri, site haritası ve llms.txt üretir; ikinci çalıştırma bir şey değiştirmez', () => {
  // başka betiğin eklediği FAQPage kopyası da temizlenmeli
  const elle = makale('optik-form', 'Optik form nedir ve nasıl doldurulur').replace('</head>', '<script type="application/ld+json">{"@type":"FAQPage"}</script></head>');
  const s = kur({ '': anaSayfa, 'optik-form': elle });
  try {
    const r = s.calistir(); assert.equal(r.kod, 0, r.cikti);
    const p = 'optik-okuma/bilgi/optik-form/index.html', h = s.oku(p), veriler = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.equal(veriler.length, 1);
    const g = JSON.parse(veriler[0][1])['@graph'], tur = (t) => g.find((x) => x['@type'] === t);
    assert.deepEqual(g.map((x) => x['@type']), ['Article', 'BreadcrumbList', 'FAQPage', 'HowTo']);
    assert.equal(tur('Article').headline, 'Optik form nedir ve nasıl doldurulur & "örnek"');
    assert.equal(tur('Article').dateModified, '2026-12-26');
    assert.deepEqual(tur('BreadcrumbList').itemListElement.map((x) => x.item), ['https://araclar.4d1a.com/', 'https://araclar.4d1a.com/optik-okuma/', URL_KOK, `${URL_KOK}optik-form/`]);
    assert.equal(tur('FAQPage').mainEntity.length, 4);
    assert.equal(tur('FAQPage').mainEntity[0].acceptedAnswer.text, cevap.replace(/<[^>]+>/g, ''));
    assert.equal(tur('HowTo').step[1].name, 'Doldurma');
    const harita = s.oku('sitemap.xml'), ll = s.oku('llms.txt');
    assert.match(harita, /bilgi\/optik-form\/<\/loc><lastmod>2026-12-26/);
    assert.match(harita, /<loc>https:\/\/araclar\.4d1a\.com\/<\/loc>/);
    assert.ok(ll.includes(`](${URL_KOK}optik-form/)`));
    s.calistir();
    assert.equal(s.oku(p), h); assert.equal(s.oku('sitemap.xml'), harita); assert.equal(s.oku('llms.txt'), ll);
  } finally { s.sil(); }
});

test('sözlük sayfasındaki terimlerden DefinedTermSet üretir', () => {
  const s = kur({ '': anaSayfa, sozluk: makale('sozluk', 'Optik okuma sözlüğü ve terimleri', '<h3 class="bb-terim" id="net">Net</h3>\n<p>Doğrudan yanlış <em>payı</em> düşülür.</p><p>Ek.</p><h3 id="kabarcik" class="x bb-terim">Kabarcık</h3><p>Yuvarlak.</p>') });
  try {
    const r = s.calistir(); assert.equal(r.kod, 0, r.cikti);
    const g = JSON.parse(s.oku('optik-okuma/bilgi/sozluk/index.html').match(/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'], k = g.find((x) => x['@type'] === 'DefinedTermSet');
    assert.equal(k['@id'], `${URL_KOK}sozluk/#sozluk`);
    assert.deepEqual(k.hasDefinedTerm.map((t) => [t.name, t.url, t.description]), [['Net', `${URL_KOK}sozluk/#net`, 'Doğrudan yanlış payı düşülür.'], ['Kabarcık', `${URL_KOK}sozluk/#kabarcik`, 'Yuvarlak.']]);
  } finally { s.sil(); }
});

test('denetim eksik alanı, kırık bağlantıyı ve doğruluk iddiasını yakalar, dosyaya dokunmaz', () => {
  const kotu = makale('kotu', 'Kötü örnek sayfa için bir başlık', '<p>Program %99 doğrulukla okur. <a href="../olmayan/">Yok</a></p>').replace(/<time[^>]*>/, '<time>');
  const s = kur({ kotu });
  try {
    const r = s.calistir('--denetle', 'kotu');
    assert.equal(r.kod, 1);
    for (const b of ['time[datetime]', 'kırık iç bağlantı: /optik-okuma/bilgi/olmayan/', 'doğruluk iddiası']) assert.ok(r.cikti.includes(b), `${b}\n${r.cikti}`);
    assert.equal(s.oku('optik-okuma/bilgi/kotu/index.html'), kotu);
  } finally { s.sil(); }
});
