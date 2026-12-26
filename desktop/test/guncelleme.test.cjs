// Güncelleme mantığı ve sürüm ayarı; Electron ve ağ taklit edilir. Çalıştırma: node --test test/guncelleme.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

let state;
const load = Module._load;
Module._load = function (name, ...rest) {
  if (name === 'electron') return state.electron;
  if (name === 'electron-updater') return { autoUpdater: state.updater };
  return load.call(this, name, ...rest);
};

function setup({ imzali = false, cevap = 0, yeni = '1.1.0', hata = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gunc-'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ imzali }));
  const s = { dir, kutular: [], acilan: [], bildirim: [], indirme: 0, kurulum: 0, denetim: 0, madde: { checked: null } };
  s.updater = {
    on() {},
    async checkForUpdates() { s.denetim++; if (hata) throw new Error('ağ yok'); return { isUpdateAvailable: !!yeni, updateInfo: { version: yeni || '1.0.0' } }; },
    async downloadUpdate() { s.indirme++; },
    quitAndInstall() { s.kurulum++; },
  };
  class Notification { constructor(o) { this.o = o; } on() {} show() { s.bildirim.push(this.o); } static isSupported() { return true; } }
  s.electron = {
    app: { isPackaged: true, getPath: () => dir, getAppPath: () => dir, getVersion: () => '1.0.0' },
    dialog: { showMessageBox: async (_w, o) => { s.kutular.push(o); return { response: cevap }; } },
    shell: { openExternal: (u) => s.acilan.push(u) }, Notification,
    Menu: { getApplicationMenu: () => ({ getMenuItemById: () => s.madde }) },
  };
  state = s;
  delete require.cache[require.resolve('../src/guncelleme')];
  s.modul = require('../src/guncelleme');
  return s;
}
const win = { isVisible: () => true };

test('izin verilmeden ağa çıkılmaz ve soru bir kez sorulur', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const s = setup({ cevap: 1 });
  await s.modul.baslat(win);
  await s.modul.baslat(win);
  t.mock.timers.tick(3 * 24 * 3600 * 1000);
  assert.equal(s.kutular.length, 1);
  assert.equal(s.denetim, 0);
  assert.equal(s.modul.otomatikMi(), false);
});

test('izin verilince denetler, menüden kapatılınca durur', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const s = setup({ cevap: 0, yeni: null });
  await s.modul.baslat(win);
  t.mock.timers.tick(15000);
  assert.equal(s.denetim, 1);
  assert.equal(s.madde.checked, true);
  s.modul.otomatikAyarla(false);
  t.mock.timers.tick(5 * 24 * 3600 * 1000);
  assert.equal(s.denetim, 1);
});

test('imzasız program indirmez, yalnızca sayfayı açar', async () => {
  const s = setup({ imzali: false, cevap: 0 });
  await s.modul.denetle(win);
  assert.equal(s.indirme, 0);
  assert.equal(s.updater.autoInstallOnAppQuit, false);
  assert.deepEqual(s.acilan, ['https://araclar.4d1a.com/optik-okuma/indir/']);
});

test('imzalı program indirir, onayla kurar, kimlik göndermez', async () => {
  const s = setup({ imzali: true, cevap: 0 });
  await s.modul.denetle(win);
  assert.equal(s.indirme, 1);
  assert.equal(s.kurulum, 1);
  assert.equal(s.updater.requestHeaders['x-user-staging-id'], '00000000-0000-0000-0000-000000000000');
});

test('internet yoksa zamanlanmış denetim sessiz kalır, elle denetim söyler', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const s = setup({ hata: true });
  await s.modul.baslat(win);
  t.mock.timers.tick(15000);
  await new Promise((ok) => setImmediate(ok));
  assert.equal(s.bildirim.length, 0);
  await s.modul.denetle(win);
  assert.match(s.kutular.at(-1).message, /denetlenemedi/);
});

test('sürüm ayarı: sertifika yoksa imzasız, tamsa zorunlu imza, eksikse hata', () => {
  const { build } = require('../imza/surum-ayari');
  const win32 = { ES_USERNAME: 'a', ES_PASSWORD: 'b', ES_TOTP_SECRET: 'c', WIN_PUBLISHER_NAME: 'd' };
  assert.equal(build({}, {}, 'win32').extraMetadata.imzali, false);
  assert.equal(build({ electronFuses: { enableNodeCliInspectArguments: true } }, win32, 'win32').electronFuses.enableNodeCliInspectArguments, false);
  assert.equal(build({}, win32, 'win32').forceCodeSigning, true);
  assert.throws(() => build({}, { ES_USERNAME: 'a' }, 'win32'), /eksik/);
  assert.equal(build({ mac: { target: ['dmg', 'zip'] } }, {}, 'darwin').mac.identity, '-');
  assert.deepEqual(build({ mac: { target: ['dmg', 'zip'] } }, {}, 'darwin').mac.target, ['dmg', 'zip']);
});

test('surum.json indirme sayfasının beklediği biçimde', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'surum-'));
  for (const f of ['P-1.0.0.exe', 'P-1.0.0-arm64.dmg', 'P-1.0.0-x64.dmg']) fs.writeFileSync(path.join(dir, f), f);
  fs.writeFileSync(path.join(dir, 'imza-durumu-windows.txt'), '- Windows: imzalı\n');
  fs.writeFileSync(path.join(dir, 'imza-durumu-mac.txt'), '- Mac: İMZASIZ.\n');
  const j = require('../imza/surum-json').build(dir, 'masaustu-v1.0.0', 'a/b');
  assert.equal(j.surum, '1.0.0');
  assert.deepEqual(j.imzali, { windows: true, mac: false });
  assert.match(j.dosyalar.macArm.url, /releases\/download\/masaustu-v1\.0\.0\/P-1\.0\.0-arm64\.dmg$/);
  assert.match(j.dosyalar.windows.sha256, /^[0-9a-f]{64}$/);
});
