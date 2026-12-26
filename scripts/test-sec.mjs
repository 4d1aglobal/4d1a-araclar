// Değişen dosyalara göre koşulacak testleri seçer. Tam tur ~37 dk; gizli depoda aylık ücretsiz Actions süresi sınırlı.
//   node scripts/test-sec.mjs <taban>            seçilenleri yazar
//   node scripts/test-sec.mjs <taban> --calistir  ve koşar
// Ortak dosya (assets, vendor, test yardımcıları…), tanınmayan dosya ya da çok sayıda sayfa değişmişse tam tur koşulur.
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, readdirSync } from 'node:fs';

const MANY = 150;
const NESTED = ['en', 'oyunlar', 'rehber', 'bilgi-bankasi'];
// Yüzlerce sayfayı tek dosyada gezen testler: dosyanın tamamı değil, adı sayfayla eşleşen testler koşulur.
const LISTS = ['mobile', 'uretilen', 'bilgi-bankasi', 'optik-bilgi'].map((n) => `tests/${n}.spec.ts`);
const NO_WEB_TEST = /^(docs|site|desktop|kopru|kopru-mac|\.claude|\.github)\/|^scripts\/|^[^/]+\.md$|^(LICENSE|\.gitignore|\.editorconfig)$/;
const HUB = /^web\/(index\.html|404\.html|cevrimdisi\.html|sw\.js|sitemap\.xml|robots\.txt|ads\.txt|llms\.txt|CNAME|_headers|_redirects|\.nojekyll|manifest\.webmanifest)$/;

// sources: sayfa kodları (yol → içerik). Başka sayfanın logic.js / parametreler.json dosyasını kullanan sayfalar da sınanır.
export function select(changed, specs, sources = {}) {
  const files = [...changed];
  for (const f of changed) {
    const m = f.match(/^web\/(.+\.(?:js|json|txt))$/);
    if (m && !/^(assets|vendor)\//.test(m[1])) for (const [s, text] of Object.entries(sources)) if (!files.includes(s) && text.includes(`../${m[1]}`)) files.push(s);
  }
  const run = new Set(), pages = new Set();
  let home = false;
  const optik = () => Object.keys(specs).filter((s) => s.startsWith('tests/optik-') && !LISTS.includes(s)).forEach((s) => run.add(s));
  for (const f of files) {
    if (f === 'scripts/test-sec.mjs' || f === '.github/workflows/build.yml') { run.add('tests/hub.spec.ts'); continue; }
    if (NO_WEB_TEST.test(f)) continue;
    if (HUB.test(f)) { run.add('tests/hub.spec.ts'); home = true; for (const s of Object.keys(specs)) if (s === 'tests/barindirma.spec.ts') run.add(s); continue; }
    if (f.startsWith('lisans-sunucu/')) { run.add('tests/optik-lisans.spec.ts'); continue; }
    if (/^tests\/.*\.spec\.ts$/.test(f)) { if (specs[f] !== undefined) run.add(f); continue; }
    if (/^tests\/optik-(?!bilgi\.json)/.test(f)) { optik(); continue; }
    if (/^tests\/(uretilen|bilgi-bankasi|optik-bilgi)\.json$/.test(f)) { run.add('tests/hub.spec.ts'); continue; } // sayfaları da değişmiştir
    const m = f.match(/^web\/([^/]+)\/(?:([^/]+)\/)?/);
    if (!m || ['assets', 'vendor'].includes(m[1])) return { full: f };
    if (m[1] === 'optik-okuma') {
      if (m[2] === 'bilgi') { const s = f.split('/')[3]; pages.add(f.split('/').length > 4 ? `optik-okuma/bilgi/${s}` : 'optik-okuma/bilgi'); if (f.split('/').length === 4 && !f.endsWith('.html')) run.add('tests/optik-bilgi.spec.ts'); } else { optik(); pages.add('optik-okuma'); }
      continue;
    }
    if (NESTED.includes(m[1])) {
      if (!m[2] && !f.endsWith('/index.html')) return { full: f }; // bölümün ortak css/js dosyası
      pages.add(m[2] ? `${m[1]}/${m[2]}` : m[1]);
    } else pages.add(m[1]);
    if (/-puan-hesapla\/parametreler\.json$/.test(f)) optik(); // kurum paneli bu katsayıları okur
  }
  if (pages.size > MANY) return { full: `${pages.size} sayfa` };
  const prefix = { oyunlar: 'oyun-' };
  for (const p of pages) {
    const [top, sub] = p.split('/');
    const byName = `tests/${sub ? prefix[top] || `${top}-` : ''}${sub || top}.spec.ts`;
    for (const [s, text] of Object.entries(specs)) if (!LISTS.includes(s) && (s === byName || new RegExp(`['"\`]/?${p}/[?#'"\`]`).test(text))) run.add(s);
  }
  if (pages.has('bilgi-bankasi') || pages.has('optik-okuma/bilgi')) run.add('tests/hub.spec.ts');
  const list = [...pages].flatMap((p) => [`: /${p}/$`, ...(p.includes('/') ? [] : [` ${p}: içerik`]), ...(p.startsWith('bilgi-bankasi/') ? [`: ${p.slice(14)}$`] : []), ...(p.startsWith('optik-okuma/bilgi') ? [`düzgün: ${p.slice(17) || '/'}${p.length > 17 ? '/' : ''}$`] : [])]);
  if (pages.has('optik-okuma/bilgi')) list.push('bütün yazıları listeler');
  if (pages.has('pdf-birlestir')) list.push('dropzone klavyeyle');
  if (home) list.push('yok: /$');
  if (pages.has('bilgi-bankasi')) list.push('Bilgi Bankası');
  return { files: [...run].sort(), grep: list.length ? list.join('|') : null };
}

function main() {
  const [base, flag] = process.argv.slice(2);
  const specs = Object.fromEntries(readdirSync('tests').filter((f) => f.endsWith('.spec.ts')).map((f) => [`tests/${f}`, readFileSync(`tests/${f}`, 'utf8')]));
  let sel;
  try {
    const files = execFileSync('git', ['-c', 'core.quotePath=false', 'diff', '--name-only', '--no-renames', base, 'HEAD'], { encoding: 'utf8', maxBuffer: 1e8 }).split('\n').filter(Boolean);
    const sources = Object.fromEntries(readdirSync('web', { recursive: true }).filter((f) => f.endsWith('.js') && !/^(assets|vendor)\//.test(f)).map((f) => [`web/${f}`, readFileSync(`web/${f}`, 'utf8')]));
    sel = select(files, specs, sources);
    console.log(`${files.length} dosya değişmiş.`);
  } catch (e) { sel = { full: `karşılaştırılamadı (${e.message.split('\n')[0]})` }; }
  const none = !sel.full && !sel.files.length && !sel.grep;
  console.log(sel.full ? `Tam tur: ${sel.full}` : none ? 'Tarayıcı testi gerekmiyor.' : `Test dosyaları: ${sel.files.join(' ') || '-'}\nListe testleri: ${sel.grep || '-'}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `gerek=${!none}\n`);
  if (flag !== '--calistir' || none) return;
  const pw = (args) => spawnSync('npx', ['playwright', 'test', ...args], { stdio: 'inherit' }).status ?? 1;
  if (sel.full) process.exit(pw([]));
  let code = 0;
  if (sel.files.length) code = pw(sel.files) || code;
  if (sel.grep) code = pw([...LISTS, '--pass-with-no-tests', '-g', sel.grep]) || code;
  process.exit(code);
}
if (process.argv[1]?.endsWith('test-sec.mjs')) main();
