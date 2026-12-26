// Optik okuma bilgi bankasının (web/optik-okuma/bilgi/) arama ve yapay zekâ görünürlüğü.
// Görünen sayfadan yapısal veri + Open Graph etiketlerini üretir, sitemap.xml'deki <!--optik-bilgi--> satırlarını ve
// web/llms.txt'yi yazar. Tekrar çalıştırmak güvenlidir. Kurallar: KURALLAR.md
//   node scripts/optik-bilgi/seo.mjs                      hepsini üret, sonra denetle
//   node scripts/optik-bilgi/seo.mjs --denetle [kisa-ad]  yalnız denetle; hata varsa çıkış kodu 1
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const web = resolve(process.env.OPTIK_BILGI_WEB || join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'web'));
const kok = join(web, 'optik-okuma', 'bilgi');
const ORIGIN = 'https://araclar.4d1a.com';
const ANA = `${ORIGIN}/optik-okuma/bilgi/`;
const IMG = `${ORIGIN}/assets/img/icon-512.png`;
const KURUM = { '@type': 'Organization', name: '4D1A', url: 'https://4d1a.com/', logo: { '@type': 'ImageObject', url: `${ORIGIN}/assets/img/logo.png` } };
const BASLA = '<!-- optik-seo:basla -->', BITIR = '<!-- optik-seo:bitis -->';

const dec = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
// satır içi etiketler sözcüğü bölmez, blok etiketleri boşluk bırakır
const text = (s) => dec((s ?? '').replace(/<\/?(?:strong|em|b|i|a|span|code|sub|sup|abbr|time|small|mark)\b[^>]*>/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const sozcuk = (s) => (s.match(/\S+/g) ?? []).length;
const sinif = (ad) => `class="(?:[^"]*\\s)?${ad}(?:\\s[^"]*)?"`;

/** Sayfanın görünen içeriğinden üreticinin kullandığı alanları okur. */
function oku(kisaAd) {
  const dosya = join(kok, kisaAd, 'index.html'), html = readFileSync(dosya, 'utf8');
  const main = (html.match(/<main[^>]*>([\s\S]*?)<\/main>/)?.[1] ?? '').replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/g, ' ');
  const bul = (r) => main.match(new RegExp(r))?.[1];
  const url = kisaAd ? `${ANA}${kisaAd}/` : ANA;
  const adim = main.match(new RegExp(`<ol(?=[^>]*${sinif('bb-adim')})([^>]*)>([\\s\\S]*?)</ol>`));
  const sss = [];
  // SSS: soru işaretiyle biten her açılır satır (düz .ba-content içinde ya da div.ba-faq içinde)
  for (const m of main.matchAll(/<details[^>]*>\s*<summary[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g)) if (text(m[1]).endsWith('?')) sss.push([text(m[1]), text(m[2])]);
  const zaman = main.match(/<time[^>]*datetime="(\d{4}-\d{2}-\d{2})"/)?.[1];
  return {
    kisaAd, dosya, html, main, url, sss, zaman,
    yayin: html.match(/"datePublished":"([^"]+)"/)?.[1] ?? zaman,
    baslik: text(html.match(/<title>([\s\S]*?)<\/title>/)?.[1]),
    aciklama: dec(html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? ''),
    canonical: html.match(/<link rel="canonical" href="([^"]+)"/)?.[1],
    h1: [...main.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => text(m[1])),
    lead: text(bul(`<p ${sinif('lead')}[^>]*>([\\s\\S]*?)</p>`)),
    kisa: [...(bul(`<section ${sinif('bb-kisa')}[^>]*>([\\s\\S]*?)</section>`) ?? '').matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((m) => text(m[1])),
    konum: [...(bul(`<ol ${sinif('ba-crumb')}[^>]*>([\\s\\S]*?)</ol>`) ?? '').matchAll(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({ name: text(m[2]), item: new URL(m[1], url).href })),
    adim: adim && { ad: dec(adim[1].match(/data-ad="([^"]+)"/)?.[1] ?? ''), adimlar: [...adim[2].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((m) => ({ ad: text(m[1].match(/<strong>([\s\S]*?)<\/strong>/)?.[1]).replace(/[.:]$/, ''), metin: text(m[1]) })) },
    // sözlük: h3.bb-terim ve hemen ardından gelen tanım paragrafı
    terimler: [...main.matchAll(new RegExp(`<h3(?=[^>]*${sinif('bb-terim')})([^>]*)>([\\s\\S]*?)</h3>\\s*<p[^>]*>([\\s\\S]*?)</p>`, 'g'))].map((m) => ({ id: m[1].match(/\bid="([^"]+)"/)?.[1], ad: text(m[2]), tanim: text(m[3]) })),
    kaynak: [...(bul(`<ul ${sinif('bb-src')}[^>]*>([\\s\\S]*?)</ul>`) ?? '').matchAll(/href="(https?:[^"]+)"/g)].map((m) => dec(m[1])),
    baglar: [...main.matchAll(/<a[^>]*href="([^"#]+)[^"]*"/g)].map((m) => { try { return new URL(dec(m[1]), url).href; } catch { return ''; } }),
  };
}

function yapisalVeri(s, hepsi) {
  const konum = { '@type': 'BreadcrumbList', itemListElement: [...s.konum, { name: s.h1[0], item: s.url }].map((o, i) => ({ '@type': 'ListItem', position: i + 1, ...o })) };
  if (!s.kisaAd) return [{ '@type': 'CollectionPage', name: s.h1[0], description: s.aciklama, inLanguage: 'tr', url: s.url, publisher: KURUM,
    mainEntity: { '@type': 'ItemList', itemListElement: hepsi.filter((m) => m.kisaAd).map((m, i) => ({ '@type': 'ListItem', position: i + 1, name: m.h1[0], url: m.url })) } }, konum];
  const g = [{ '@type': 'Article', headline: s.h1[0], description: s.aciklama, inLanguage: 'tr', mainEntityOfPage: s.url, image: IMG, datePublished: s.yayin, dateModified: s.zaman,
    wordCount: sozcuk(text(s.main)), isPartOf: { '@type': 'CollectionPage', '@id': ANA, name: 'Optik Okuma Bilgi Bankası' }, author: { '@type': 'Organization', name: '4D1A', url: 'https://4d1a.com/' }, publisher: KURUM,
    ...(s.kaynak.length ? { citation: s.kaynak } : {}) }, konum];
  if (s.sss.length) g.push({ '@type': 'FAQPage', mainEntity: s.sss.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
  if (s.adim) g.push({ '@type': 'HowTo', name: s.adim.ad, inLanguage: 'tr', step: s.adim.adimlar.map((a, i) => ({ '@type': 'HowToStep', position: i + 1, name: a.ad || `${i + 1}. adım`, text: a.metin })) });
  if (s.terimler.length) {
    const kume = `${s.url}#sozluk`;
    g.push({ '@type': 'DefinedTermSet', '@id': kume, name: s.h1[0], inLanguage: 'tr', hasDefinedTerm: s.terimler.map((t) => ({ '@type': 'DefinedTerm', '@id': `${s.url}#${t.id}`, url: `${s.url}#${t.id}`, name: t.ad, description: t.tanim, inDefinedTermSet: kume })) });
  }
  return g;
}

function sayfayaYaz(s, hepsi) {
  const etiketler = [['property', 'og:type', s.kisaAd ? 'article' : 'website'], ['property', 'og:locale', 'tr_TR'], ['property', 'og:site_name', '4D1A'], ['property', 'og:title', s.baslik],
    ['property', 'og:description', s.aciklama], ['property', 'og:url', s.url], ['property', 'og:image', IMG], ['name', 'twitter:card', 'summary']].map(([k, a, v]) => `  <meta ${k}="${a}" content="${attr(v)}">\n`).join('');
  const veri = JSON.stringify({ '@context': 'https://schema.org', '@graph': yapisalVeri(s, hepsi) }).replace(/</g, '\\u003c');
  const blok = `  ${BASLA}\n${etiketler}  <script type="application/ld+json">${veri}</script>\n  ${BITIR}\n`;
  // bu sayfalarda yapısal veri ve paylaşım etiketlerinin tek sahibi bu betiktir; elle ya da başka betikle eklenen silinir
  const temiz = s.html.replace(new RegExp(`[ \\t]*${BASLA}[\\s\\S]*?${BITIR}\\n?`, 'g'), '')
    .replace(/[ \t]*<script type="application\/ld\+json">[\s\S]*?<\/script>\n?/g, '').replace(/[ \t]*<meta (?:property="og:|name="twitter:)[^>]*>\n?/g, '');
  const yeni = temiz.replace(/[ \t]*<\/head>/, () => `${blok}</head>`);
  if (yeni !== s.html) writeFileSync(s.dosya, yeni);
}

function siteHaritasi(hepsi) {
  const p = join(web, 'sitemap.xml');
  const eski = readFileSync(p, 'utf8').replace(/[^\n]*<!--optik-bilgi-->\n?/g, '');
  const son = hepsi.map((s) => s.zaman).filter(Boolean).sort().at(-1);
  const satirlar = hepsi.map((s) => { const gun = s.kisaAd ? s.zaman : son; return `  <url><loc>${s.url}</loc>${gun ? `<lastmod>${gun}</lastmod>` : ''}</url><!--optik-bilgi-->\n`; }).join('');
  writeFileSync(p, eski.replace('</urlset>', () => `${satirlar}</urlset>`));
}

function llms(hepsi) {
  const tek = (s) => s.replace(/[[\]]/g, '');
  writeFileSync(join(web, 'llms.txt'), `# 4D1A Araçlar

> 4D1A'nın Türkçe araç ve bilgi sitesi. Araçlar tarayıcıda çalışır; seçilen dosyalar sunucuya yüklenmez.

## Optik okuma bilgi bankası

Optik form, cevap kâğıdı, sınav okuma ve sonuç değerlendirme üzerine Türkçe makaleler.

${hepsi.map((s) => `- [${tek(s.h1[0])}](${s.url}): ${s.aciklama}`).join('\n')}

## Sitenin öteki bölümleri

- [Optik Okuma](${ORIGIN}/optik-okuma/): 4D1A'nın cevap kâğıdı okuma programının sayfası
- [Bilgi Bankası](${ORIGIN}/bilgi-bankasi/): hesaplama, eğitim, iş ve günlük yaşam üzerine makaleler
- [Tüm araçlar](${ORIGIN}/): PDF, görüntü, hesaplama ve eğitim araçları

## İletişim ve ilkeler

- [Hakkımızda](${ORIGIN}/hakkimizda/)
- [İletişim](${ORIGIN}/iletisim/)
- [Gizlilik](${ORIGIN}/gizlilik/)
`);
}

/** Kural ihlallerini döndürür: hata yayını engeller, uyarı düzeltilmesi iyi olur. */
function denetle(s, hepsi) {
  const hata = [], uyari = [], ara = (n, a, b) => n >= a && n <= b;
  if (s.h1.length !== 1) hata.push(`h1 sayısı ${s.h1.length}, 1 olmalı`);
  if (s.canonical !== s.url) hata.push(`canonical ${s.canonical ?? 'yok'}, ${s.url} olmalı`);
  if (!ara(s.baslik.length, 30, 65)) uyari.push(`title ${s.baslik.length} karakter (30–65)`);
  if (!s.aciklama) hata.push('meta description yok'); else if (!ara(s.aciklama.length, 110, 160)) uyari.push(`description ${s.aciklama.length} karakter (110–160)`);
  if (/<meta name="robots"[^>]*noindex/.test(s.html)) hata.push('sayfa noindex');
  for (const alan of ['baslik', 'aciklama']) if (s[alan] && hepsi.some((o) => o !== s && o[alan] === s[alan])) hata.push(`${alan} başka sayfayla aynı`);
  if (!s.konum.length) hata.push('ol.ba-crumb konum satırı yok');
  for (const b of s.baglar) if (b.startsWith(`${ORIGIN}/`)) {
    const yol = decodeURIComponent(new URL(b).pathname), hedef = join(web, yol, yol.endsWith('/') ? 'index.html' : '');
    if (!existsSync(hedef)) hata.push(`kırık iç bağlantı: ${yol}`);
  }
  if (!s.kisaAd) return { hata, uyari };
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s.kisaAd)) hata.push('kısa ad yalnız a-z, 0-9 ve tire içermeli');
  if (!s.zaman) hata.push('time[datetime] tarihi yok');
  if (!s.lead) hata.push('p.lead özeti yok'); else {
    if (!ara(sozcuk(s.lead), 30, 70)) uyari.push(`lead ${sozcuk(s.lead)} sözcük (30–70)`);
    if (/^(bu (yazı|makale|sayfa|rehber)|yukarıda|aşağıda)/i.test(s.lead)) uyari.push('lead doğrudan cevapla başlamıyor');
  }
  if (!s.kisa.length) hata.push('section.bb-kisa yok'); else if (!ara(s.kisa.length, 3, 6)) uyari.push(`kısa cevap ${s.kisa.length} madde (3–6)`);
  if (s.sss.length < 4) hata.push(`SSS ${s.sss.length} soru, en az 4 olmalı`);
  for (const [q, a] of s.sss) if (!ara(sozcuk(a), 15, 80)) uyari.push(`SSS cevabı ${sozcuk(a)} sözcük (15–80): ${q}`);
  if (s.adim && (!s.adim.ad || s.adim.adimlar.length < 2)) hata.push('ol.bb-adim için data-ad ve en az 2 adım gerekir');
  const kimlikler = s.terimler.map((t) => t.id), h3 = (s.main.match(new RegExp(`<h3(?=[^>]*${sinif('bb-terim')})`, 'g')) ?? []).length;
  if (h3 !== s.terimler.length) hata.push(`${h3 - s.terimler.length} h3.bb-terim başlığının hemen ardında tanım paragrafı yok`);
  if (kimlikler.includes(undefined) || new Set(kimlikler).size !== kimlikler.length) hata.push('h3.bb-terim başlıklarının her birinde ayrı bir id olmalı');
  const n = sozcuk(text(s.main));
  if (n < 700) uyari.push(`metin ${n} sözcük (en az 700)`);
  if (new Set(s.baglar.filter((b) => b.startsWith(ANA) && b !== ANA && b !== s.url)).size < 2) uyari.push('ilgili makalelere en az 2 bağlantı yok');
  if (!s.baglar.includes(`${ORIGIN}/optik-okuma/`)) uyari.push('Optik Okuma sayfasına bağlantı yok');
  // doğruluk iddiası: yüzde ile doğruluk/başarı/hata sözcüğü yan yana (net hesabındaki yüzdeler takılmasın diye dar tutuldu)
  const iddia = text(s.main).match(/(?:%\s?\d+(?:,\d+)?|yüzde \d+)(?:['’]\S+)?\s+(?:doğruluk|doğrulukla|hatasız|isabet)\S*|hatasız okur|sıfır hata/i);
  if (iddia) hata.push(`doğruluk iddiası olabilir: "${iddia[0]}"`);
  return { hata, uyari };
}

const sadece = process.argv.includes('--denetle'), secili = sadece ? process.argv[process.argv.indexOf('--denetle') + 1] : undefined;
const adlar = !existsSync(kok) ? [] : ['', ...readdirSync(kok, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()].filter((a) => existsSync(join(kok, a, 'index.html')));
if (secili && !adlar.includes(secili)) { console.error(`Sayfa bulunamadı: ${secili}`); process.exit(1); }
const sayfalar = adlar.map(oku);
if (!sayfalar.length) { console.log('Bilgi bankasında sayfa yok; bir şey yazılmadı.'); process.exit(0); }
let hataSayisi = 0;
const sonuclar = sayfalar.map((s) => [s, denetle(s, sayfalar)]);
for (const [s, { hata, uyari }] of sonuclar) {
  if (secili && s.kisaAd !== secili) continue;
  hataSayisi += hata.length;
  console.log(`${hata.length ? '✗' : '✓'} ${s.kisaAd || '(ana sayfa)'}`);
  for (const h of hata) console.log(`    hata: ${h}`);
  for (const u of uyari) console.log(`    uyarı: ${u}`);
}
if (!sadece) {
  // zorunlu alanı eksik sayfa üretime girmez; yarım yapısal veri çıkmasın
  const hazir = sayfalar.filter((s) => s.h1.length === 1 && s.aciklama && (s.zaman || !s.kisaAd));
  for (const s of hazir) sayfayaYaz(s, hazir);
  siteHaritasi(hazir); llms(hazir);
  console.log(`${hazir.length} sayfa işlendi; sitemap.xml ve llms.txt güncellendi.`);
}
process.exit(hataSayisi ? 1 : 0);
