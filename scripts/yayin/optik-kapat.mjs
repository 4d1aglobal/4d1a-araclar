// Optik okumayı yayından kaldırır (26.12.2026): yeni sürüm hazır olana dek sitede yalnızca "yeni sürüm hazırlanıyor"
// sayfası, velilere gönderilmiş bağlantıların açtığı karne sayfası ve bilgi bankası (bilgi/) kalır. Kaynak kod web/ içinde durur; bu betik yalnız
// yayına giden kopyada çalışır (deploy.yml). Kurumların tarayıcısındaki kayıtlara (IndexedDB, localStorage) dokunmaz.
// Yeni sürüm yayınlanırken: deploy.yml'deki "Optik okumayı kapat" adımını ve bu dosyayı silmek yeterlidir.
//   node scripts/yayin/optik-kapat.mjs <yayın klasörü>
import { readFileSync, writeFileSync, readdirSync, rmSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const kok = process.argv[2];
if (!kok) { console.error('Kullanım: node scripts/yayin/optik-kapat.mjs <yayın klasörü>'); process.exit(1); }
const optik = join(kok, 'optik-okuma'), oku = (p) => readFileSync(p, 'utf8');
/** Beklenen metin bulunamazsa yayın durur; yarım kapanmış bir site çıkmasın. */
function degistir(metin, eski, yeni) {
  const yeniMetin = metin.replace(eski, () => yeni);
  if (yeniMetin === metin) throw new Error(`Beklenen metin bulunamadı: ${eski}`);
  return yeniMetin;
}

// karne sayfası kendi çözücüsünü taşır; böylece kurum/ klasöründen hiçbir dosya yayında kalmaz
const karne = oku(join(optik, 'karne/index.html'));
const goster = degistir(oku(join(optik, 'karne/goster.js')), "import { decodeReport } from '../kurum/karne.js';", "import { decodeReport } from './coz.js';");
const cozucu = `import { inflateSync, strFromU8 } from '../../vendor/fflate@0.8.3/fflate.browser.mjs';
export function decodeReport(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return JSON.parse(strFromU8(inflateSync(Uint8Array.from(b, (c) => c.charCodeAt(0)))));
}
`;

const ANA = `<main>
    <div class="ba-container"><section class="ba-tool" style="max-width:720px;margin:0 auto" aria-labelledby="ok-baslik">
      <h1 id="ok-baslik">Optik Okuma: yeni sürüm hazırlanıyor</h1>
      <p>Programın önceki sürümü yayından kaldırıldı. Yeni sürüm hazır olduğunda bu adreste açılacak.</p>
      <h2>Daha önce kullandıysanız</h2>
      <p>Öğrenci, sınav ve sonuç kayıtlarınız silinmedi. Kayıtlar kendi bilgisayarınızda, programı kullandığınız tarayıcıda durur. Yeni sürüm açılana kadar bu tarayıcının site verilerini temizlemeyin.</p>
      <p>Velilere gönderdiğiniz sonuç bağlantıları çalışmaya devam eder.</p>
      <h2>Bu arada</h2>
      <p>Form hazırlama, tarama, net hesabı ve sonuç analizi yazıları için <a href="../../optik-okuma/bilgi/">Optik Okuma Bilgi Bankası</a> açık.</p>
      <h2>Sorularınız için</h2>
      <p><a href="mailto:bilgi@4d1a.com">bilgi@4d1a.com</a> adresine ya da <a href="https://wa.me/905354105721" rel="noopener">WhatsApp</a> üzerinden bize yazabilirsiniz.</p>
      <p><a href="../../">Öteki ücretsiz araçlara dönün</a></p>
    </section></div>
  </main>`;
let sayfa = degistir(karne, /<main>[\s\S]*<\/main>/, ANA);
sayfa = degistir(sayfa, /<title>[^<]*<\/title>/, '<title>Optik Okuma: yeni sürüm hazırlanıyor | 4D1A</title>\n  <meta name="description" content="Optik okuma programının yeni sürümü hazırlanıyor. Kayıtlarınız tarayıcınızda durur, veli sonuç bağlantıları çalışmaya devam eder.">');
sayfa = degistir(sayfa, /\n\s*<meta name="referrer"[^>]*>/, '');
sayfa = degistir(sayfa, /<style>[\s\S]*?<\/style>/, '');
sayfa = degistir(sayfa, '<script type="module" src="goster.js"></script>', '<script type="module" src="../../assets/js/pwa.js"></script>');
const ust = degistir(degistir(sayfa, /\.\.\/\.\.\//g, '../'), /\n\s*<meta name="robots"[^>]*>/, '\n  <link rel="canonical" href="https://araclar.4d1a.com/optik-okuma/">');

for (const ad of readdirSync(optik)) if (!['karne', 'bilgi'].includes(ad)) rmSync(join(optik, ad), { recursive: true });
writeFileSync(join(optik, 'karne/goster.js'), goster);
writeFileSync(join(optik, 'karne/coz.js'), cozucu);
writeFileSync(join(optik, 'index.html'), ust);
for (const ad of ['kurum', 'dogruluk']) { mkdirSync(join(optik, ad)); writeFileSync(join(optik, ad, 'index.html'), sayfa); }

// ana sayfadaki kart
const ana = join(kok, 'index.html');
writeFileSync(ana, degistir(oku(ana), /(href="optik-okuma\/">)[\s\S]*?Aracı aç →<\/span>/, 'href="optik-okuma/">Optik Okuma (Cevap Kâğıdı Okuyucu)</a><span class="tag tag-beta">Yakında</span><p>Yeni sürüm hazırlanıyor. Önceki sürüm yayından kaldırıldı.</p><span class="go" aria-hidden="true">Bilgi al →</span>'));

// çevrimdışı önbellekte kalmış eski program dosyaları da silinsin; öteki araçların önbelleği durur
writeFileSync(join(kok, 'sw.js'), oku(join(kok, 'sw.js')) + `
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.open(VERSION).then(async (c) => {
    for (const k of await c.keys()) { const p = new URL(k.url).pathname; if (p.startsWith(ROOT + 'optik-okuma/') && !/^(karne|bilgi)\\//.test(p.slice((ROOT + 'optik-okuma/').length))) await c.delete(k); }
  }));
});
`);
console.log('Optik okuma kapatıldı. Yayında kalan dosyalar:', readdirSync(optik, { recursive: true }).filter((f) => /\./.test(f)).join(', '));
