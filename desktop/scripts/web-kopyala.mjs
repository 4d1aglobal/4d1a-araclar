// web/ içinden programın ihtiyacı olan dosyaları desktop/web/ altına kopyalar. Reklam yükleyici, PWA kaydı ve
// site geneli sayfalar girmez. Kopyalanan kodun andığı kütüphane ve parametre dosyaları eksikse hata verir.
import { cp, mkdir, readFile, readdir, rm, writeFile, access } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const kaynak = join(kok, 'web'), hedef = join(kok, 'desktop', 'web');

const YOLLAR = [
  'optik-okuma',
  'assets/css/ba.css', 'assets/img', 'assets/js/ba.js', 'assets/js/motion.js',
  'vendor/fonts/4d1a', 'vendor/fonts/ibm-plex', 'vendor/fonts/dejavu-sans@2.37',
  'vendor/fflate@0.8.3', 'vendor/jsqr@1.4.0', 'vendor/pdf-lib@1.17.1', 'vendor/pdf-lib-fontkit@1.1.1',
  'vendor/pdfjs-dist@4.10.38', 'vendor/qrcode@1.5.1', 'vendor/xlsx@0.20.3',
  ...['lgs', 'tyt', 'ayt', 'kpss', 'ales', 'dgs', 'yds'].map((x) => `${x}-puan-hesapla/parametreler.json`),
];

await rm(hedef, { recursive: true, force: true });
for (const y of YOLLAR) {
  await mkdir(dirname(join(hedef, y)), { recursive: true });
  await cp(join(kaynak, y), join(hedef, y), { recursive: true });
}

async function* dosyalar(d) {
  for (const e of await readdir(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) yield* dosyalar(p); else yield p;
  }
}
const var_ = (p) => access(p).then(() => true, () => false);
const eksik = [];
for await (const p of dosyalar(join(hedef, 'optik-okuma'))) {
  if (!/\.(html|js)$/.test(p)) continue;
  let m = await readFile(p, 'utf8');
  if (p.endsWith('.html')) {
    m = m.replace(/\s*<script\b[^>]*\bsrc="[^"]*\/(ads|pwa)\.js"[^>]*><\/script>/g, '').replace(/\s*<link rel="manifest"[^>]*>/g, '');
    if (/ads\.js|pwa\.js|googlesyndication/.test(m)) throw new Error(`Reklam ya da PWA kodu kaldı: ${relative(hedef, p)}`);
    await writeFile(p, m);
    for (const [, y] of m.matchAll(/<(?:script|link|img)\b[^>]*\b(?:src|href)="([^"#]+)"/g)) {
      if (/^(https?|data):/.test(y)) continue;
      if (!(await var_(join(dirname(p), y)))) eksik.push(`${relative(hedef, p)} → ${y}`);
    }
  }
  for (const [, y] of m.matchAll(/(?:\$\{VENDOR\}|vendor\/)([\w@.\-/]+\.m?js)/g)) if (!(await var_(join(hedef, 'vendor', y)))) eksik.push(`${relative(hedef, p)} → vendor/${y}`);
  for (const [, y] of m.matchAll(/dosya: '([\w-]+)'/g)) if (!(await var_(join(hedef, y, 'parametreler.json')))) eksik.push(`${relative(hedef, p)} → ${y}/parametreler.json`);
}
const css = await readFile(join(hedef, 'assets/css/ba.css'), 'utf8');
for (const [, y] of css.matchAll(/url\("?(\.\.\/[^")]+)/g)) if (!(await var_(join(hedef, 'assets/css', y)))) eksik.push(`ba.css → ${y}`);
if (eksik.length) throw new Error(`Pakette eksik dosya var; YOLLAR listesine ekleyin:\n${[...new Set(eksik)].join('\n')}`);
console.log('web dosyaları hazır: desktop/web');
