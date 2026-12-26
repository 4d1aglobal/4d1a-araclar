// Sayfalar app://optik adresinden, paketin içindeki web/ klasöründen sunulur. IndexedDB ve localStorage (öğrenciler,
// sonuçlar, lisans) bu adrese bağlıdır: ADRES ilk sürümden sonra DEĞİŞMEZ.
const { readFile } = require('node:fs/promises');
const { existsSync, statSync } = require('node:fs');
const path = require('node:path');

const SEMA = 'app', KONAK = 'optik';
const ADRES = `${SEMA}://${KONAK}`;
const SITE = 'https://araclar.4d1a.com';
const KOPRU = 'http://127.0.0.1:47115';
// Sayfanın erişebileceği internet adresleri. Tam adres yazılır; *.workers.dev gibi joker kullanılmaz (orada herkes adres açabilir).
// Lisans sunucusuna yalnızca lisans kodu ve rastgele bilgisayar kimliği gider; kod girilmemişse bağlanılmaz.
const IZINLI_SUNUCULAR = ['https://optik-lisans.4d1a.workers.dev'];
const WEB = path.join(__dirname, '..', 'web');

const TUR = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.wasm': 'application/wasm',
};
const CSP = [
  "default-src 'none'", "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:", "worker-src 'self' blob:", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:", "media-src 'self' blob: mediastream:", "font-src 'self' data: blob:", `connect-src 'self' data: blob: ${[KOPRU, ...IZINLI_SUNUCULAR].join(' ')}`,
  "frame-src 'self' blob:", "base-uri 'none'", "form-action 'self'",
].join('; ');

/** Uygulama adresini paketteki dosyaya çevirir; paket dışına çıkan ya da olmayan yol için null. */
function dosyaYolu(adres) {
  let u; try { u = new URL(adres); } catch { return null; }
  if (u.protocol !== `${SEMA}:` || u.host !== KONAK) return null;
  let yol; try { yol = decodeURIComponent(u.pathname); } catch { return null; }
  if (yol.includes('\0') || yol.includes('\\')) return null;
  const p = path.join(WEB, yol.endsWith('/') ? `${yol}index.html` : yol);
  if (!p.startsWith(WEB + path.sep)) return null;
  return existsSync(p) && statSync(p).isFile() ? p : null;
}

async function sun(istek) {
  const p = dosyaYolu(istek.url);
  if (!p) return new Response('Bulunamadı', { status: 404 });
  return new Response(await readFile(p), {
    headers: { 'Content-Type': TUR[path.extname(p).toLowerCase()] || 'application/octet-stream', 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache' },
  });
}

/** Programda olmayan site sayfasının (ör. puan hesaplama) internetteki adresi. */
const siteAdresi = (adres) => { const u = new URL(adres); return SITE + u.pathname + u.search + u.hash; };

module.exports = { SEMA, ADRES, SITE, KOPRU, IZINLI_SUNUCULAR, dosyaYolu, sun, siteAdresi };
