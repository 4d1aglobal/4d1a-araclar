// Programı gerçekten açıp dener. PROGRAM ortam değişkeni verilirse kurulu/paketli exe, verilmezse kaynak sürüm çalışır.
const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, mkdirSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright-core');

const kok = path.join(__dirname, '..');
const goruntu = path.join(kok, 'dist', 'goruntu');
mkdirSync(goruntu, { recursive: true });

async function ac(veri) {
  const args = [`--user-data-dir=${veri}`, '--use-fake-device-for-media-stream'];
  if (process.platform === 'linux') args.push('--no-sandbox');
  const app = process.env.PROGRAM
    ? await _electron.launch({ executablePath: process.env.PROGRAM, args })
    : await _electron.launch({ executablePath: require('electron'), args: [kok, ...args] });
  const s = await app.firstWindow();
  await s.waitForSelector('#tab-ogrenci');
  return { app, s };
}

test('program açılır, örnek kâğıtları okur, veriyi saklar ve internete çıkmaz', { timeout: 240_000 }, async (t) => {
  const veri = mkdtempSync(path.join(tmpdir(), 'optik-'));
  t.after(() => rmSync(veri, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }));
  let { app, s } = await ac(veri);
  const hatalar = [];
  s.on('pageerror', (e) => hatalar.push(e.message));
  s.on('console', (m) => { if (m.type() === 'error' && !/127\.0\.0\.1:47115|ERR_CONNECTION_REFUSED|Refused to connect/.test(m.text() + m.location().url)) hatalar.push(m.text()); });

  await t.test('sayfa program adresinden ve site menüsü olmadan gelir', async () => {
    assert.equal(await s.evaluate(() => location.origin), 'app://optik');
    assert.equal(await s.evaluate(() => window.isSecureContext && typeof window.showDirectoryPicker === 'function' && typeof require === 'undefined'), true);
    assert.match(await s.evaluate(() => window.masaustu.surum), /^\d+\.\d+\.\d+/);
    await s.waitForFunction(() => getComputedStyle(document.querySelector('.ba-header')).display === 'none');
  });

  await t.test('internete istek gitmez', async () => {
    assert.equal(await s.evaluate(() => fetch('https://araclar.4d1a.com/').then(() => 'gitti', () => 'engellendi')), 'engellendi');
    // aynı barındırıcıdaki başka bir adres de kapalıdır
    assert.equal(await s.evaluate(() => fetch('https://baska.workers.dev/').then(() => 'gitti', () => 'engellendi')), 'engellendi');
    // sayfanın CSP'si olmadan da ana süreç engeller
    assert.equal(await app.evaluate(({ session }) => session.defaultSession.fetch('https://araclar.4d1a.com/').then(() => 'gitti', () => 'engellendi')), 'engellendi');
  });

  await t.test('kamera açılır, mikrofon açılmaz', async () => {
    const dene = (o) => s.evaluate((k) => navigator.mediaDevices.getUserMedia(k).then((x) => { x.getTracks().forEach((i) => i.stop()); return 'açıldı'; }, (e) => e.name), o);
    assert.equal(await dene({ video: true }), 'açıldı');
    assert.equal(await dene({ audio: true }), 'NotAllowedError');
    assert.equal(await dene({ audio: true, video: true }), 'NotAllowedError');
  });

  await t.test('örnek veriler yüklenir', async () => {
    await s.click('#kg-load');
    await s.waitForFunction(() => document.querySelectorAll('#st-rows tr').length >= 12);
    await s.screenshot({ path: path.join(goruntu, 'ogrenciler.png') });
  });

  await t.test('örnek taranmış kâğıtlar indirilir ve okunur', async () => {
    const pdf = path.join(veri, 'ornek.pdf');
    await app.evaluate(({ session }, p) => { session.defaultSession.once('will-download', (_e, d) => { d.setSavePath(p); global.indi = new Promise((r) => d.once('done', (_x, st) => r(st))); }); }, pdf);
    await s.click('#tab-ogrenci');
    await s.click('#kg-scan');
    for (let i = 0; i < 60 && !(await app.evaluate(() => !!global.indi)); i++) await s.waitForTimeout(500);
    assert.equal(await app.evaluate(() => global.indi), 'completed');
    await s.click('#tab-okuma');
    await s.setInputFiles('#rd-drop input', pdf);
    await s.waitForFunction(() => document.querySelectorAll('#rd-rows tr').length > 0, null, { timeout: 90_000 });
    await s.waitForTimeout(3000);
    console.log(await s.evaluate(() => `${document.querySelector('#kp-status').innerText}\n${document.querySelector('#rd-rows').innerText}`));
    await s.screenshot({ path: path.join(goruntu, 'okuma.png') });
  });

  await t.test('tarama köprüsü programla birlikte çalışır', { skip: !process.env.KOPRU_BEKLE }, async () => {
    const durum = () => s.evaluate(() => fetch('http://127.0.0.1:47115/durum').then((r) => r.json(), () => null));
    let d = null;
    for (let i = 0; i < 40 && !d; i++) { d = await durum(); if (!d) await s.waitForTimeout(500); }
    assert.ok(d, 'köprü yanıt vermedi');
    assert.equal(d.eslesik, true);
    // anahtarı bilmeyen başka bir program ya da sayfa cihaz listesini göremez
    const r = await fetch('http://127.0.0.1:47115/durum', { headers: { Origin: 'app://optik' } }).then((x) => x.json());
    assert.equal(r.eslesik, false); assert.equal(r.cihazlar, undefined);
    assert.equal((await fetch('http://127.0.0.1:47115/durum', { headers: { Origin: 'https://ornek.com' } })).status, 403);
  });

  await t.test('sayfada hata oluşmaz', () => assert.deepEqual(hatalar, []));

  await t.test('dış bağlantı sistem tarayıcısına verilir, programda sayfa değişmez', async () => {
    await app.evaluate(({ shell, dialog }) => { global.acilan = []; global.soru = 0; dialog.showMessageBoxSync = () => { global.soru++; return 1; }; shell.openExternal = async (u) => { global.acilan.push(u); }; });
    await s.evaluate(() => { setTimeout(() => {
      for (const [h, t] of [['https://wa.me/905000000000', '_blank'], ['file:///C:/Windows/win.ini', '_blank'], ['../../net-hesaplama/', '']]) {
        const a = document.createElement('a'); a.href = h; if (t) a.target = t; document.body.append(a); a.click(); a.remove();
      }
    }, 50); });
    await new Promise((r) => setTimeout(r, 1500));
    assert.deepEqual((await app.evaluate(() => global.acilan)).sort(), ['https://araclar.4d1a.com/net-hesaplama/', 'https://wa.me/905000000000']);
    assert.equal(await app.evaluate(() => global.soru), 0); // okunmuş kâğıtlar varken bile gereksiz soru çıkmaz
    assert.match(s.url(), /^app:\/\/optik\/optik-okuma\/kurum\//);
  });

  await t.test('kapatıp açınca öğrenciler durur', async () => {
    await app.close();
    ({ app, s } = await ac(veri));
    await s.waitForFunction(() => document.querySelectorAll('#st-rows tr').length >= 12);
  });
  await app.close();
  if (process.env.KOPRU_BEKLE) await t.test('program kapanınca köprü de kapanır', async () => {
    let acik = true;
    for (let i = 0; i < 20 && acik; i++) { await new Promise((r) => setTimeout(r, 500)); acik = await fetch('http://127.0.0.1:47115/durum').then(() => true, () => false); }
    assert.equal(acik, false);
  });
});
