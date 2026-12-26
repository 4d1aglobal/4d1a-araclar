// 4D1A Optik Okuma masaüstü programı: web/optik-okuma sayfalarını paketin içinden açar. Sayfa, lisans denetimi dışında internete
// istek gönderemez; yalnızca paketteki dosyalara ve bu bilgisayardaki tarama köprüsüne erişir (KVKK).
const { app, BrowserWindow, dialog, protocol, screen, session, shell } = require('electron');
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { SEMA, ADRES, KOPRU, IZINLI_SUNUCULAR, dosyaYolu, sun, siteAdresi } = require('./protokol');
const kopru = require('./kopru');
const menu = require('./menu');
const guncelleme = require('./guncelleme');

const MAC = process.platform === 'darwin';
// platforma özgü ek dosya henüz yoksa program onsuz çalışır
const mac = MAC && existsSync(path.join(__dirname, 'mac.js')) ? require('./mac') : null;
const IZINLER = new Set(['media', 'clipboard-sanitized-write', 'fileSystem', 'persistent-storage', 'local-network-access', 'local-network', 'loopback-network']);

protocol.registerSchemesAsPrivileged([{ scheme: SEMA, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true } }]);
app.setAppUserModelId('com.4d1a.optikokuma');
// Chromium'un kendi arka plan istekleri (yazım sözlüğü, bileşen güncelleme) de kapalıdır
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-background-networking');

let pencere = null;
const bizden = (u) => { try { const x = new URL(u); return `${x.protocol}//${x.host}` === ADRES; } catch { return false; } };

/** Bağlantıyı sistemin tarayıcısında ya da uygulamasında açar; yalnızca bilinen türler. */
function disariAc(adres) {
  if (bizden(adres)) adres = siteAdresi(adres);
  if (/^(https:|mailto:|tel:)/i.test(adres)) shell.openExternal(adres).catch(() => {});
}

function oturumuKur() {
  const s = session.defaultSession;
  s.setSpellCheckerLanguages([]); // yoksa Chromium açılışta Google sunucusundan yazım sözlüğü indirir
  s.setSpellCheckerEnabled(false);
  s.protocol.handle(SEMA, sun);
  // kâğıt okumak için yalnızca kamera açılır, mikrofon açılmaz
  s.setPermissionRequestHandler((_wc, izin, cevap, ayrinti) => cevap(IZINLER.has(izin) && bizden(ayrinti.requestingUrl) && (izin !== 'media' || (ayrinti.mediaTypes || []).every((x) => x === 'video'))));
  s.setPermissionCheckHandler((_wc, izin, kaynak, ayrinti) => IZINLER.has(izin) && bizden(kaynak) && (izin !== 'media' || ayrinti.mediaType !== 'audio'));
  // Chromium bu klasörlerin kendisini izletmez; tarayıcı yazılımları ise çoğunlukla tam buraya kaydeder
  s.on('file-system-access-restricted', (_e, d, cevap) => {
    const serbest = ['documents', 'downloads', 'desktop', 'pictures'].map((x) => path.resolve(app.getPath(x)));
    if (bizden(d.origin) && d.isDirectory && serbest.includes(path.resolve(d.path))) { cevap('allow'); return; }
    dialog.showMessageBoxSync(pencere, { type: 'warning', title: '4D1A Optik Okuma', message: 'Bu klasör izlenemez.', detail: 'Sistem klasörü yerine tarayıcınızın kaydettiği klasörü ya da Belgeler içinde bir klasör seçin.', buttons: ['Tamam'] });
    cevap('tryAgain');
  });
  // CSP'ye ek ikinci engel: lisans sunucusu dışında sayfadan internete istek çıkmaz
  s.webRequest.onBeforeRequest((d, cevap) => {
    const u = d.url;
    cevap({ cancel: !(bizden(u) || /^(blob|data|devtools|chrome-extension|chrome|about):/.test(u) || [KOPRU, ...IZINLI_SUNUCULAR].some((x) => u.startsWith(`${x}/`))) });
  });
  s.webRequest.onBeforeSendHeaders({ urls: [`${KOPRU}/*`] }, (d, cevap) => {
    const k = kopru.anahtar(); const h = d.requestHeaders;
    if (k && d.method !== 'OPTIONS') { for (const ad of Object.keys(h)) if (ad.toLowerCase() === 'x-kopru-anahtar') delete h[ad]; h['X-Kopru-Anahtar'] = k; }
    cevap({ requestHeaders: h });
  });
}

const konumDosyasi = () => path.join(app.getPath('userData'), 'pencere.json');
function sonKonum() {
  try {
    const k = JSON.parse(readFileSync(konumDosyasi(), 'utf8'));
    const a = screen.getDisplayMatching(k).workArea;
    const gorunur = k.x < a.x + a.width - 80 && k.x + k.width > a.x + 80 && k.y >= a.y - 10 && k.y < a.y + a.height - 80;
    return gorunur && k.width >= 400 && k.height >= 300 ? k : {};
  } catch { return {}; }
}

function pencereAc() {
  const k = sonKonum();
  pencere = new BrowserWindow({
    width: k.width || 1280, height: k.height || 860, x: k.x, y: k.y, minWidth: 720, minHeight: 520,
    show: false, backgroundColor: '#ffffff', title: '4D1A Optik Okuma',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), additionalArguments: [`--optik-surum=${app.getVersion()}`],
      contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false,
      backgroundThrottling: false, // pencere küçültülmüşken de tarama klasörü izlenir
    },
  });
  const w = pencere;
  if (k.buyuk) w.maximize();
  w.once('ready-to-show', () => w.show());
  w.on('page-title-updated', (e) => e.preventDefault());
  w.on('close', () => { try { writeFileSync(konumDosyasi(), JSON.stringify({ ...w.getNormalBounds(), buyuk: w.isMaximized() })); } catch { /* konum saklanamadı */ } });
  w.on('closed', () => { if (pencere === w) pencere = null; });

  const wc = w.webContents, css = readFileSync(path.join(__dirname, 'masaustu.css'), 'utf8');
  wc.on('dom-ready', () => wc.insertCSS(css));
  wc.on('will-navigate', (e) => {
    if (!bizden(e.url) || !dosyaYolu(e.url)) { e.preventDefault(); disariAc(e.url); }
  });
  wc.setWindowOpenHandler(({ url }) => {
    if (bizden(url) && dosyaYolu(url)) wc.loadURL(url); else disariAc(url);
    return { action: 'deny' };
  });
  // sayfa "kaydedilmemiş iş var" dediğinde kapanış sessizce engellenmesin, kullanıcıya sorulsun
  wc.on('will-prevent-unload', (e) => {
    const s = dialog.showMessageBoxSync(w, { type: 'question', title: '4D1A Optik Okuma', message: 'Kaydedilmemiş işiniz var.', detail: 'Çıkarsanız okunan ama kaydedilmeyen kâğıtlar kaybolur.', buttons: ['Vazgeç', 'Yine de çık'], defaultId: 0, cancelId: 0, noLink: true });
    if (s === 1) e.preventDefault();
  });
  wc.on('render-process-gone', (_e, d) => {
    if (d.reason === 'clean-exit') return;
    dialog.showMessageBoxSync(w, { type: 'error', title: '4D1A Optik Okuma', message: 'Sayfa beklenmedik biçimde kapandı.', detail: 'Kaydedilmiş öğrenci ve sonuçlar duruyor. Sayfa yeniden açılacak.', buttons: ['Tamam'] });
    if (!w.isDestroyed()) wc.reload();
  });
  w.loadURL(`${ADRES}/optik-okuma/kurum/`);
  return w;
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (pencere) { if (pencere.isMinimized()) pencere.restore(); pencere.show(); pencere.focus(); } });
  app.whenReady().then(() => {
    oturumuKur();
    menu.kur();
    kopru.baslat();
    guncelleme.baslat(pencereAc());
    if (mac) mac.kur({ app, menu, pencere: () => pencere, pencereAc });
    app.on('activate', () => { if (!pencere) pencereAc(); });
  });
  app.on('window-all-closed', () => { if (!MAC) app.quit(); });
  app.on('quit', () => kopru.durdur());
}
