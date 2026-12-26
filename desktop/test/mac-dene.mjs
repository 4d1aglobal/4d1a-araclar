// Kurulu Mac programını gerçek Mac'te dener: açılış, okuma, klasör izleme, kapatıp açınca verinin durması.
// Kullanım: node desktop/test/mac-dene.mjs <çalıştırılabilir dosya> <arm64|x64>
// Kâğıtlar form.js'in ürettiği sahte taramalardır; okuma doğruluğunu değil, programın çalıştığını gösterir.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';

const [exe, arch] = process.argv.slice(2);
const KEY = 'ABCDEEDCBAABCDEEDCBAABCDEEDCBAABCDEEDCBA';
const cikti = path.resolve('deneme-ciktisi'); mkdirSync(cikti, { recursive: true });
// Belgeler altındaki klasör: Chromium'un ve macOS'un korumalı saydığı yerlerden biri
const taramalar = mkdtempSync(path.join(os.homedir(), 'Documents', 'tarama-'));
// Kendi veri klasörü: bu Mac'teki gerçek kurulumun kayıtlarına dokunmaz, sonraki denemeyi de etkilemez
const veri = mkdtempSync(path.join(os.tmpdir(), 'optik-veri-'));
const sure = Number(process.env.ACILIS_SURESI) || 90_000;
const adim = (s) => console.log(`✓ ${s}`);

async function ac() {
  const t = Date.now();
  const app = await _electron.launch({ executablePath: exe, args: [`--user-data-dir=${veri}`], timeout: sure });
  const page = await app.firstWindow({ timeout: sure });
  page.setDefaultTimeout(30_000);
  await page.waitForLoadState('load');
  console.log(`  açılış ${((Date.now() - t) / 1000).toFixed(1)} sn`);
  return { app, page };
}
const kurum = (page) => page.goto('app://optik/optik-okuma/kurum/');
const kagit = async (page, o) => Buffer.from(await page.evaluate(async (x) => {
  const F = await import('/optik-okuma/form.js');
  return F.sample(x.n, 5, x.key, x.seed, x).canvas.toDataURL('image/png').split(',')[1];
}, o), 'base64');
const bekle = async (page, sec, n) => page.waitForFunction(([s, k]) => document.querySelectorAll(s).length === k, [sec, n], { timeout: 60_000 });

let { app, page } = await ac();
const hatalar = []; const dis = [];
page.on('pageerror', (e) => hatalar.push(String(e)));
page.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith('http://127.0.0.1:47115')) dis.push(r.url()); });
try {
  const bilgi = await app.evaluate(({ app: a, Menu }) => ({ arch: process.arch, ad: a.name, surum: a.getVersion(), veri: a.getPath('userData'), menu: Menu.getApplicationMenu()?.items.map((x) => x.label) }));
  console.log(bilgi, page.url());
  assert.equal(bilgi.arch, arch);
  assert.equal(realpathSync(bilgi.veri), realpathSync(veri));
  assert.ok(bilgi.menu.includes('Düzen'));
  adim(`açıldı (${bilgi.arch})`);

  await kurum(page);
  assert.equal(await page.evaluate(() => 'showDirectoryPicker' in window && isSecureContext), true);
  await page.locator('#st-file').setInputFiles({ name: 'liste.csv', mimeType: 'text/csv', buffer: Buffer.from('No;Ad Soyad;Sınıf\n101;Deneme Bir;12-A\n102;Deneme İki;12-A\n') });
  await bekle(page, '#st-rows tr', 2);
  await page.locator('#tab-sinav').click(); await page.locator('#ex-new').click();
  await page.locator('#ex-ad').fill('Mac denemesi'); await page.locator('#ex-tarih').fill('2026-12-01');
  await page.locator('#ex-n').fill('40'); await page.locator('#ex-sections').fill('Türkçe 1-20\nMatematik 21-40'); await page.locator('#ex-keyA').fill(KEY);
  await page.locator('#ex-form button[type=submit]').click();
  await bekle(page, '#ex-rows tr', 1);
  adim('öğrenci listesi ve sınav kaydedildi');

  await page.locator('#tab-okuma').click();
  const k1 = await kagit(page, { n: 40, key: KEY, seed: 51, rot: 0.9, student: { name: 'Deneme Bir', no: '101', cls: '' } });
  const k2 = await kagit(page, { n: 40, key: KEY, seed: 52, rot: -0.8, student: { name: 'Deneme İki', no: '102', cls: '' } });
  await page.locator('#rd-drop input[type=file]').setInputFiles({ name: 'k1.png', mimeType: 'image/png', buffer: k1 });
  await bekle(page, '#rd-rows tr', 1);
  adim('dosyadan kâğıt okundu');

  // Klasör izleme: macOS'un klasör seçme penceresi otomatik sürülemez. Aynı gerçek klasör, bırakma olayıyla verilir.
  await page.evaluate(() => {
    window.__klasor = new Promise((ok, red) => {
      addEventListener('dragover', (e) => e.preventDefault(), true);
      addEventListener('drop', (e) => { e.preventDefault(); e.stopImmediatePropagation(); e.dataTransfer.items[0].getAsFileSystemHandle().then(ok, red); }, { capture: true, once: true });
    });
    window.showDirectoryPicker = () => window.__klasor;
  });
  const cdp = await page.context().newCDPSession(page);
  const data = { items: [], files: [taramalar], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await cdp.send('Input.dispatchDragEvent', { type, x: 200, y: 200, data });
  await page.locator('#rd-watch').click();
  await page.waitForFunction(() => document.getElementById('rd-source-info').textContent.includes('izleniyor'));
  // pencere gizliyken de izlenmeli: operatör tarayıcı yazılımının penceresinde çalışır
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].hide());
  writeFileSync(path.join(taramalar, 'k2.png'), k2);
  const t = Date.now(); await bekle(page, '#rd-rows tr', 2);
  adim(`klasöre düşen kâğıt, pencere gizliyken ${((Date.now() - t) / 1000).toFixed(1)} sn'de okundu`);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].show());
  await page.screenshot({ path: path.join(cikti, `okuma-${arch}.png`) });

  // Deneme sınırı: iki kâğıt haktan düşmüş olmalı; hak bitince yeni kâğıt durur, okunmuş kâğıt yeniden okunur
  const metin = (sec, t) => page.waitForFunction(([s, x]) => document.querySelector(s).textContent.includes(x), [sec, t], { timeout: 60_000 });
  await metin('#kp-trial', '98 kâğıt hakkınız kaldı');
  await page.evaluate(() => localStorage.setItem('optik-deneme', '100'));
  const k3 = await kagit(page, { n: 40, key: KEY, seed: 53, student: { name: 'Yeni', no: '909', cls: '' } });
  await page.locator('#rd-drop input[type=file]').setInputFiles({ name: 'k3.png', mimeType: 'image/png', buffer: k3 });
  await metin('#kp-error', 'ücretsiz deneme bitti');
  assert.equal(await page.locator('#rd-rows tr').count(), 2);
  await page.locator('#rd-drop input[type=file]').setInputFiles({ name: 'k1.png', mimeType: 'image/png', buffer: k1 });
  await bekle(page, '#rd-rows tr', 3);
  adim('deneme sınırı 100 kâğıtta durdurdu, okunmuş kâğıt yeniden okundu');
  assert.deepEqual(hatalar, []); assert.deepEqual(dis, []);
  adim('sayfa hatası yok, internete istek yok');

  await app.close();
  ({ app, page } = await ac());
  await kurum(page);
  await bekle(page, '#st-rows tr', 2);
  adim('kapatıp açınca kayıtlar duruyor');
  await page.screenshot({ path: path.join(cikti, `acilis-${arch}.png`) });
} catch (e) {
  await page.screenshot({ path: path.join(cikti, `hata-${arch}.png`) }).catch(() => {});
  console.error('Sayfa hataları:', hatalar, 'Dış istekler:', dis);
  throw e;
} finally { await app.close().catch(() => {}); }
