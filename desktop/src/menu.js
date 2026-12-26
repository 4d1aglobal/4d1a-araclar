const { Menu, shell, dialog, app } = require('electron');
const { ADRES, SITE } = require('./protokol');
const guncelleme = require('./guncelleme');

const git = (yol) => (_m, w) => { if (w) w.loadURL(ADRES + yol); };

/** Ortak menü bölümleri; Mac kendi menüsünü mac.js içinde bunlarla kurabilir. */
const bolumler = {
  git: () => ({
    label: 'Git', submenu: [
      { label: 'Kurum paneli', accelerator: 'CmdOrCtrl+1', click: git('/optik-okuma/kurum/') },
      { label: 'Tek sınav oku', accelerator: 'CmdOrCtrl+2', click: git('/optik-okuma/') },
      { label: 'Doğruluk kiti', accelerator: 'CmdOrCtrl+3', click: git('/optik-okuma/dogruluk/') },
    ],
  }),
  duzen: () => ({
    label: 'Düzen', submenu: [
      { label: 'Geri al', role: 'undo' }, { label: 'Yinele', role: 'redo' }, { type: 'separator' },
      { label: 'Kes', role: 'cut' }, { label: 'Kopyala', role: 'copy' }, { label: 'Yapıştır', role: 'paste' }, { label: 'Tümünü seç', role: 'selectAll' },
    ],
  }),
  gorunum: () => ({
    label: 'Görünüm', submenu: [
      { label: 'Yakınlaştır', role: 'zoomIn', accelerator: 'CmdOrCtrl+Plus' }, { label: 'Uzaklaştır', role: 'zoomOut' }, { label: 'Gerçek boyut', role: 'resetZoom' },
      { type: 'separator' }, { label: 'Tam ekran', role: 'togglefullscreen' },
    ],
  }),
  yardim: () => ({
    label: 'Yardım', submenu: [
      { label: 'Kullanım kılavuzu (internet)', click: () => shell.openExternal(`${SITE}/optik-okuma/kurum/`) },
      { label: 'Gizlilik (internet)', click: () => shell.openExternal(`${SITE}/gizlilik/`) },
      { label: 'Bize yazın', click: () => shell.openExternal('mailto:bilgi@4d1a.com') },
      { type: 'separator' },
      { label: 'Güncellemeleri denetle…', click: (_m, w) => guncelleme.denetle(w) },
      { id: 'otomatik-guncelleme', label: 'Günde bir kez kendiliğinden denetle', type: 'checkbox', checked: guncelleme.otomatikMi(), click: (m) => guncelleme.otomatikAyarla(m.checked) },
      { type: 'separator' },
      {
        label: 'Hakkında', click: (_m, w) => dialog.showMessageBox(w, {
          type: 'info', title: 'Hakkında', message: `4D1A Optik Okuma ${app.getVersion()} (Beta)`,
          detail: 'Kâğıtlar ve öğrenci verileri bu bilgisayarda kalır. Lisans denetiminde yalnızca lisans kodu ve rastgele bir bilgisayar kimliği gönderilir.\n\n© 2026 4D1A Global Teknoloji Sanayi ve Ticaret Ltd. Şti.', buttons: ['Tamam'],
        }),
      },
    ],
  }),
};

function kur() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Dosya', submenu: [{ label: 'Çıkış', role: 'quit', accelerator: 'Alt+F4' }] },
    bolumler.duzen(), bolumler.git(), bolumler.gorunum(), bolumler.yardim(),
  ]));
}
module.exports = { kur, bolumler };
