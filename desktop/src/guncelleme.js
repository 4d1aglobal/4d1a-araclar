'use strict';
// Otomatik güncelleme.
// Gizlilik: kullanıcı ilk açılışta izin vermeden ağa çıkılmaz; yalnızca sürüm bilgisi istenir, öğrenci verisi ya da
// bilgisayarı tanıtan bir kimlik gönderilmez.
// İmzasız derlemede dosya indirilip kurulmaz: gelen paketin bizden geldiği doğrulanamaz, macOS da zaten reddeder.
// O durumda yalnızca indirme sayfasına bağlantı gösterilir.
const { app, dialog, shell, Menu, Notification } = require('electron');
const fs = require('fs');
const path = require('path');

const DOWNLOAD_PAGE = 'https://araclar.4d1a.com/optik-okuma/indir/';
const FIRST_CHECK_MS = 15 * 1000;
const REPEAT_MS = 24 * 60 * 60 * 1000;

let updater = null;
let running = null;     // süren denetim
let ready = null;       // indirilip kurulmayı bekleyen sürüm
let notified = null;    // bildirimi gösterilmiş sürüm
let timers = [];

const settingsFile = () => path.join(app.getPath('userData'), 'guncelleme.json');

function readSettings() {
  try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { return {}; }
}

function writeSettings(value) {
  try { fs.writeFileSync(settingsFile(), JSON.stringify(value)); } catch (e) { console.warn('Güncelleme ayarı yazılamadı:', e.message); }
}

/** Sürüm hattı imzalı derlemede package.json'a `imzali: true` yazar. */
function isSigned() {
  try { return require(path.join(app.getAppPath(), 'package.json')).imzali === true; } catch { return false; }
}

function getUpdater() {
  if (updater) return updater;
  updater = require('electron-updater').autoUpdater;
  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = isSigned();
  updater.allowDowngrade = false;
  // Kitaplık her istekte kalıcı, rastgele bir kurulum kimliği yollar; kimseyi izlemediğimiz için sabitlenir.
  updater.requestHeaders = { 'x-user-staging-id': '00000000-0000-0000-0000-000000000000' };
  updater.logger = null;
  updater.on('error', () => {}); // hatalar çağıran yerde ele alınır
  return updater;
}

/**
 * Sürümü sorar, imzalı derlemede yeni sürümü indirir.
 * @returns {Promise<{durum: 'guncel'|'var'|'hazir', surum: string}>}
 */
function check() {
  if (ready) return Promise.resolve({ durum: 'hazir', surum: ready });
  if (running) return running;
  running = (async () => {
    const u = getUpdater();
    const result = await u.checkForUpdates();
    if (!result || !result.isUpdateAvailable) return { durum: 'guncel', surum: app.getVersion() };
    const surum = result.updateInfo.version;
    if (!isSigned()) return { durum: 'var', surum };
    await u.downloadUpdate();
    ready = surum;
    return { durum: 'hazir', surum };
  })().finally(() => { running = null; });
  return running;
}

/** Zamanlanmış denetim okumayı bölmez: pencere açmaz, yalnızca bildirim gösterir. İnternet yoksa sessiz kalır. */
async function quietCheck() {
  let r;
  try { r = await check(); } catch { return; }
  if (r.durum === 'guncel' || notified === r.surum || !Notification.isSupported()) return;
  notified = r.surum;
  const n = new Notification(r.durum === 'hazir'
    ? { title: `Sürüm ${r.surum} hazır`, body: 'Programı kapattığınızda kurulacak. Kayıtlarınız olduğu gibi kalır.' }
    : { title: `Yeni sürüm var: ${r.surum}`, body: 'İndirme sayfasını açmak için tıklayın.' });
  if (r.durum === 'var') n.on('click', () => shell.openExternal(DOWNLOAD_PAGE));
  n.show();
}

function schedule() {
  stop();
  const first = setTimeout(quietCheck, FIRST_CHECK_MS);
  const repeat = setInterval(quietCheck, REPEAT_MS);
  timers = [first, repeat];
}

function stop() {
  timers.forEach((t) => clearTimeout(t));
  timers = [];
}

/** Açılışta bir kez çağrılır. İzin henüz sorulmadıysa sorar. */
async function baslat(win) {
  // OPTIK_GUNCELLEME=kapali: otomatik kurulum denemesinde soru çıkmasın, ağa gidilmesin
  if (!app.isPackaged || process.env.OPTIK_GUNCELLEME === 'kapali') return;
  if (!win.isVisible()) await new Promise((ok) => win.once('show', ok));
  const s = readSettings();
  if (typeof s.otomatik !== 'boolean') {
    const { response } = await dialog.showMessageBox(win, {
      type: 'question',
      title: 'Güncellemeler',
      message: 'Yeni sürümler günde bir kez denetlensin mi?',
      detail: 'Yalnızca sürüm numarası sorulur. Öğrenci bilgisi ve taranan kâğıtlar bilgisayarınızdan çıkmaz. Bu ayarı menüden değiştirebilirsiniz.',
      buttons: ['Denetlensin', 'Hayır'],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    });
    s.otomatik = response === 0;
    writeSettings(s);
    const item = Menu.getApplicationMenu()?.getMenuItemById('otomatik-guncelleme');
    if (item) item.checked = s.otomatik;
  }
  if (s.otomatik) schedule();
}

/** Menüdeki "Güncellemeleri denetle". */
async function denetle(win) {
  const box = (o) => dialog.showMessageBox(win, { type: 'info', title: 'Güncellemeler', noLink: true, ...o });
  if (!app.isPackaged) { await box({ message: 'Geliştirme sürümünde güncelleme denetlenmez.' }); return; }
  let r;
  try {
    r = await check();
  } catch (e) {
    console.warn('Güncelleme denetlenemedi:', e.message);
    await box({ type: 'warning', message: 'Güncelleme denetlenemedi.', detail: 'İnternet bağlantınızı kontrol edip yeniden deneyin. Program internet olmadan da çalışır.' });
    return;
  }
  if (r.durum === 'guncel') { await box({ message: `Program güncel (sürüm ${r.surum}).` }); return; }
  if (r.durum === 'var') {
    const { response } = await box({ message: `Yeni sürüm var: ${r.surum}`, detail: 'Yeni kurulum dosyasını indirip çalıştırın. Kayıtlarınız olduğu gibi kalır.', buttons: ['İndirme sayfasını aç', 'Sonra'], defaultId: 0, cancelId: 1 });
    if (response === 0) shell.openExternal(DOWNLOAD_PAGE);
    return;
  }
  const { response } = await box({ message: `Sürüm ${r.surum} kurulmaya hazır.`, detail: 'Süren bir okuma varsa önce bitmesini bekleyin. "Sonra" derseniz programı kapattığınızda kurulur.', buttons: ['Yeniden başlat ve kur', 'Sonra'], defaultId: 1, cancelId: 1 });
  if (response === 0) getUpdater().quitAndInstall(false, true);
}

/** Menüdeki "Otomatik denetle" onay kutusu için. */
const otomatikMi = () => readSettings().otomatik === true;
function otomatikAyarla(value) {
  writeSettings({ ...readSettings(), otomatik: !!value });
  if (value && app.isPackaged) schedule(); else stop();
}

module.exports = { baslat, denetle, otomatikMi, otomatikAyarla };
