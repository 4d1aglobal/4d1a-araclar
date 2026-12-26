// Kurulum dosyasını bu bilgisayarda baştan sona dener: kur → aç → sentetik kâğıt oku → kapat/aç → kaldır.
// Kullanım: node scripts/kurulum-denemesi/deneme.mjs --kurulum <dosya.exe|dosya.dmg> [--cikti <klasör>]
// Kurulu olmayan bir Chromium ile kuru deneme: --exe <chromium> --adres http://127.0.0.1:3100/optik-okuma/kurum/
// Kâğıtlar sayfanın kendi örnek üreticisiyle çizilir (sentetik). Bu deneme kurulumun çalıştığını gösterir;
// gerçek kurşun kalem ve gerçek tarayıcıyla okuma doğruluğunu göstermez.
import { chromium } from '@playwright/test';
import { spawn, execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values: arg } = parseArgs({ options: {
  kurulum: { type: 'string' }, cikti: { type: 'string', default: 'deneme-cikti' }, exe: { type: 'string' }, adres: { type: 'string' },
} });
const OUT = resolve(arg.cikti), PORT = 9333, KEY = 'ABCDE'.repeat(8);
const WIN = process.platform === 'win32', MAC = process.platform === 'darwin';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });

const report = { sistem: `${process.platform} ${process.arch}`, dosya: arg.kurulum || null, adimlar: [], notlar: [] };
async function step(name, fn) {
  const t = Date.now();
  try {
    const value = await fn();
    report.adimlar.push({ ad: name, sonuc: 'geçti', sure: Date.now() - t });
    console.log(`✓ ${name}`);
    return value;
  } catch (e) {
    report.adimlar.push({ ad: name, sonuc: 'kaldı', sure: Date.now() - t, hata: String(e.message || e) });
    console.error(`✗ ${name}\n  ${e.message || e}`);
    throw e;
  }
}
const note = (s) => { report.notlar.push(s); console.log(`  not: ${s}`); };
function check(ok, message) { if (!ok) throw new Error(message); }
async function until(fn, ms, message) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(message);
    await sleep(500);
  }
}

/* ---------- kurma ve kaldırma ---------- */
const ps = (script) => execFileSync('powershell', ['-NoProfile', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; ${script}`], { encoding: 'utf8' }).trim();
/** Windows "Yüklü uygulamalar" kaydı. */
function winEntry() {
  const out = ps(`Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like '*Optik Okuma*' } | Select-Object -First 1 DisplayName,DisplayVersion,InstallLocation,DisplayIcon,UninstallString,QuietUninstallString | ConvertTo-Json -Compress`);
  return out ? JSON.parse(out) : null;
}
async function installWin(file) {
  execFileSync(file, ['/S'], { timeout: 300_000 });
  const e = await until(winEntry, 60_000, 'Program "Yüklü uygulamalar" listesinde görünmedi');
  const exe = (e.DisplayIcon || '').replace(/,-?\d+$/, '').replace(/^"|"$/g, '');
  check(existsSync(exe), `Program dosyası bulunamadı: ${exe}`);
  note(`${e.DisplayName} ${e.DisplayVersion} → ${exe}`);
  const imza = ps(`(Get-AuthenticodeSignature -LiteralPath '${file.replace(/'/g, "''")}').Status`);
  note(`Kurulum dosyasının imzası: ${imza}`);
  return { exe, entry: e };
}
async function uninstallWin({ exe, entry }) {
  const cmd = entry.QuietUninstallString || `${entry.UninstallString} /S`;
  const m = cmd.match(/^"([^"]+)"\s*(.*)$/) || cmd.match(/^(\S+)\s*(.*)$/);
  execFileSync(m[1], m[2].split(/\s+/).filter(Boolean), { timeout: 300_000 });
  // kaldırıcı kendini geçici klasöre kopyalayıp hemen döner; dosyaların silinmesi beklenir
  await until(() => !existsSync(exe) && !winEntry(), 120_000, 'Kaldırmadan sonra program dosyası ya da listedeki kaydı duruyor');
}
function installMac(file) {
  const mount = mkdtempSync(join(tmpdir(), 'optik-dmg-'));
  execFileSync('hdiutil', ['attach', file, '-nobrowse', '-readonly', '-mountpoint', mount], { timeout: 120_000 });
  let app;
  try {
    app = readdirSync(mount).find((f) => f.endsWith('.app'));
    check(app, 'DMG içinde .app yok');
    check(readdirSync(mount).includes('Applications'), 'DMG içinde Uygulamalar klasörü kısayolu yok');
    check(!existsSync(join('/Applications', app)), `/Applications/${app} zaten var`);
    execFileSync('ditto', [join(mount, app), join('/Applications', app)]);
  } finally { execFileSync('hdiutil', ['detach', mount, '-force']); }
  const path = join('/Applications', app), plist = join(path, 'Contents/Info.plist');
  const read = (k) => execFileSync('plutil', ['-extract', k, 'raw', plist], { encoding: 'utf8' }).trim();
  const exe = join(path, 'Contents/MacOS', read('CFBundleExecutable'));
  note(`${app} ${read('CFBundleShortVersionString')} · ${execFileSync('lipo', ['-archs', exe], { encoding: 'utf8' }).trim()}`);
  execFileSync('codesign', ['--verify', '--deep', '--strict', path], { stdio: 'pipe' });
  try { execFileSync('spctl', ['--assess', '--type', 'execute', path], { stdio: 'pipe' }); note('Gatekeeper: kabul'); }
  catch { note('Gatekeeper: ret (Apple onayı yok; kullanıcı ilk açılışta uyarı görür)'); }
  return { exe, app: path };
}

/* ---------- programı sürme ---------- */
let launches = 0;
async function launch(exe) {
  const extra = arg.adres ? ['--headless', '--no-sandbox', `--user-data-dir=${join(OUT, 'profil')}`, arg.adres] : [];
  // güncelleme sorusu kapalı: deneme ağa çıkmasın ve pencereyi soru örtmesin
  const child = spawn(exe, [`--remote-debugging-port=${PORT}`, `--log-net-log=${join(OUT, `ag-${++launches}.json`)}`, ...extra], { stdio: 'ignore', env: { ...process.env, OPTIK_GUNCELLEME: 'kapali' } });
  let exited = false;
  child.on('exit', () => { exited = true; });
  child.on('error', () => { exited = true; });
  const browser = await until(async () => {
    check(!exited, 'Program açılır açılmaz kapandı');
    return chromium.connectOverCDP(`http://127.0.0.1:${PORT}`).catch(() => null);
  }, 60_000, 'Program 60 saniyede açılmadı');
  const page = await until(() => browser.contexts().flatMap((c) => c.pages()).find((p) => !/^(devtools|about|chrome):/.test(p.url())), 30_000, 'Program penceresi bulunamadı');
  const errors = [], external = [], origin = new URL(page.url()).host;
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('dialog', (d) => d.accept().catch(() => {}));
  page.on('request', (r) => { const u = new URL(r.url()); if (!['blob:', 'data:'].includes(u.protocol) && u.host !== origin) external.push(r.url()); });
  await page.waitForLoadState();
  if (!(await page.locator('#tab-okuma').count())) {
    note(`Açılış sayfası Kurum Paneli değil (${page.url()}); panele gidildi`);
    await page.goto(new URL('/optik-okuma/kurum/', page.url()).href);
  }
  await page.locator('#tab-okuma').waitFor({ timeout: 30_000 });
  const close = async () => {
    await page.evaluate(() => setTimeout(() => window.close(), 50)).catch(() => {});
    await until(() => exited, 10_000, '').catch(() => {
      // Mac'te pencere kapanınca program açık kalabilir; süreç burada sonlandırılır
      if (WIN) execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); else child.kill();
    });
    // açık bir soru penceresi nazik kapanışı engellerse süreç zorla sonlandırılır
    if (!WIN) await until(() => exited, 8000, '').catch(() => { note('Program zorla kapatıldı'); child.kill('SIGKILL'); });
    await browser.close().catch(() => {});
    await until(() => exited, 20_000, 'Program kapanmadı');
    await sleep(1500);
  };
  return { page, errors, external, close };
}

/** Programın tamamının (yalnız sayfanın değil) ağ kaydındaki bu bilgisayar dışı adresler. */
function outsideUrls() {
  const urls = new Set();
  for (let i = 1; i <= launches; i++) {
    const f = join(OUT, `ag-${i}.json`);
    check(existsSync(f), `Ağ kaydı yok: ${f}`);
    for (const [, u] of readFileSync(f, 'utf8').matchAll(/"url":"((?:https?|wss?):\/\/[^"]+)"/g)) {
      if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(u).hostname)) urls.add(u);
    }
  }
  return [...urls];
}

const STUDENTS = [['101', 'Elif Kaya'], ['102', 'Mert Yıldız'], ['203', 'Zeynep Arslan']];
async function readSheets(page) {
  await page.locator('#tab-ogrenci').click();
  await page.locator('#st-file').setInputFiles({ name: 'liste.csv', mimeType: 'text/csv', buffer: Buffer.from('No;Ad Soyad;Sınıf\n' + STUDENTS.map((s) => `${s[0]};${s[1]};12-A`).join('\n') + '\n') });
  await until(async () => (await page.locator('#st-rows tr').count()) === STUDENTS.length, 15_000, 'Öğrenci listesi içe alınmadı');
  await page.locator('#tab-sinav').click();
  await page.locator('#ex-new').click();
  await page.locator('#ex-ad').fill('Kurulum denemesi');
  await page.locator('#ex-n').fill('40');
  await page.locator('#ex-keyA').fill(KEY);
  await page.locator('#ex-form button[type=submit]').click();
  await until(async () => (await page.locator('#ex-rows tr').count()) === 1, 15_000, 'Sınav kaydedilmedi');
  const sheets = await page.evaluate(async ({ key, students }) => {
    const F = await import(new URL('../form.js', location.href).href);
    return students.map(([no, name], i) => {
      const s = F.sample(40, 5, key, 50 + i, { rot: i % 2 ? -0.8 : 0.9, student: { name, no, cls: '' } });
      return { png: s.canvas.toDataURL('image/png').split(',')[1], truth: s.truth };
    });
  }, { key: KEY, students: STUDENTS });
  await page.locator('#tab-okuma').click();
  await page.locator('#rd-drop input[type=file]').setInputFiles(sheets.map((s, i) => ({ name: `kagit-${i + 1}.png`, mimeType: 'image/png', buffer: Buffer.from(s.png, 'base64') })));
  await until(async () => (await page.locator('#rd-rows tr').count()) === STUDENTS.length, 60_000, 'Kâğıtlar 60 saniyede okunmadı');
  const expected = sheets.map((s, i) => ({ no: STUDENTS[i][0], answers: s.truth.map((p) => (p < 0 ? ' ' : 'ABCDE'[p])).join('') }));
  await compare(page, expected);
  dosyalar = sheets.map((s, i) => ({ name: `kagit-${i + 1}.png`, mimeType: 'image/png', buffer: Buffer.from(s.png, 'base64') }));
  return expected;
}
let dosyalar = [];
/** Deneme sınırı kurulu programda da çalışıyor mu: okunan kâğıt haktan düşer; hak bitince yeni kâğıt durur, eski kâğıt yeniden okunur. */
async function trialLimit(page) {
  const satir = () => page.locator('#rd-rows tr').count(), kutu = () => page.locator('#kp-trial').innerText(), n = STUDENTS.length;
  await until(async () => (await kutu()).includes(`${100 - n} kâğıt hakkınız kaldı`), 15_000, 'Okunan kâğıtlar deneme hakkından düşmedi');
  await page.evaluate(() => { localStorage.setItem('optik-deneme', '100'); });
  const yeni = await page.evaluate(async (key) => {
    const F = await import(new URL('../form.js', location.href).href);
    return F.sample(40, 5, key, 77, { student: { name: 'Yeni', no: '909', cls: '' } }).canvas.toDataURL('image/png').split(',')[1];
  }, KEY);
  const input = page.locator('#rd-drop input[type=file]');
  await input.setInputFiles({ name: 'yeni.png', mimeType: 'image/png', buffer: Buffer.from(yeni, 'base64') });
  await until(async () => (await page.locator('#kp-error').innerText()).includes('ücretsiz deneme bitti'), 60_000, 'Hak bitince okuma durmadı');
  check(await satir() === n, 'Hak bittiği hâlde yeni kâğıt okundu');
  await input.setInputFiles(dosyalar[0]);
  await until(async () => await satir() === n + 1, 60_000, 'Hak bitince okunmuş kâğıt yeniden okunamadı');
}
/** Kayıtlı sonuçlar beklenen cevaplarla birebir aynı mı? (sayfanın kendi veri katmanından okunur) */
async function compare(page, expected) {
  let last;
  await until(async () => {
    last = await page.evaluate(async () => (await (await import(new URL('db.js', location.href).href)).all('sonuc')).map((r) => ({ no: r.no, answers: r.answers })));
    return expected.every((e) => last.some((r) => r.no === e.no && r.answers.padEnd(40) === e.answers));
  }, 15_000, '').catch(() => { throw new Error(`Okunan cevaplar beklenenle aynı değil.\n  beklenen: ${JSON.stringify(expected)}\n  okunan: ${JSON.stringify(last)}`); });
}

/* ---------- akış ---------- */
let installed = null, app = null, failed = false;
try {
  if (arg.exe) installed = { exe: arg.exe };
  else {
    check(arg.kurulum && (WIN || MAC), 'Windows ya da Mac üzerinde --kurulum <dosya> gerekir');
    const file = resolve(arg.kurulum);
    installed = await step('Kur', () => (WIN ? installWin(file) : installMac(file)));
  }
  app = await step('Aç', () => launch(installed.exe));
  const expected = await step('Örnek kâğıtları oku (sentetik)', () => readSheets(app.page));
  await app.page.screenshot({ path: join(OUT, 'okuma.png') }).catch((e) => note(`Ekran görüntüsü alınamadı: ${e.message}`));
  await step('Deneme sınırı: 100 kâğıtta durur, okunmuş kâğıt yeniden okunur', () => trialLimit(app.page));
  await step('Pencere dışarıya istek göndermedi, hata vermedi', () => {
    check(!app.external.length, `Dış istekler: ${app.external.join(', ')}`);
    check(!app.errors.length, `Sayfa hataları: ${app.errors.join(' | ')}`);
  });
  await step('Kapat, yeniden aç, sonuçlar duruyor', async () => {
    await app.close(); app = null;
    app = await launch(installed.exe);
    await compare(app.page, expected);
  });
  await step('Kapat', async () => { await app.close(); app = null; });
  // çıplak Chromium kendi arka plan isteklerini yapar; bu adım yalnızca program için anlamlıdır
  if (!arg.adres) await step('Program internete hiç bağlanmadı', () => { const u = outsideUrls(); check(!u.length, `Dış adresler: ${u.join(', ')}`); });
} catch (e) {
  failed = true;
  if (!report.adimlar.some((a) => a.sonuc === 'kaldı')) console.error(e);
  if (app) { await app.page.screenshot({ path: join(OUT, 'hata.png') }).catch(() => {}); await app.close().catch(() => {}); }
}
if (installed && !arg.exe) {
  await step('Kaldır', async () => {
    if (WIN) await uninstallWin(installed);
    else { rmSync(installed.app, { recursive: true }); check(!existsSync(installed.app), 'Program silinmedi'); }
  }).catch(() => { failed = true; });
}

writeFileSync(join(OUT, 'rapor.json'), JSON.stringify(report, null, 2));
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, [`### ${failed ? '❌' : '✅'} Kurulum denemesi · ${report.sistem}`, '',
    '| Adım | Sonuç | Süre |', '|---|---|---|', ...report.adimlar.map((a) => `| ${a.ad} | ${a.sonuc}${a.hata ? `: ${a.hata.split('\n')[0].replace(/\|/g, '/')}` : ''} | ${(a.sure / 1000).toFixed(1)} sn |`), '',
    ...report.notlar.map((n) => `- ${n}`), '', '_Kâğıtlar sentetiktir; bu deneme gerçek kalem ve tarayıcıyla okuma doğruluğunu göstermez._', ''].join('\n'));
}
process.exit(failed ? 1 : 0);
