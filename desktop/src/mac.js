// Mac'e özgü davranış: Mac menüsü ve disk görüntüsünden açılınca Uygulamalar'a taşıma. main.js yalnızca macOS'ta çağırır.
const { Menu, dialog } = require('electron');

function macMenusu(ad, bolumler) {
  return Menu.buildFromTemplate([
    { label: ad, submenu: [
      { label: `${ad} Hakkında`, role: 'about' },
      { type: 'separator' },
      { label: 'Servisler', role: 'services' },
      { type: 'separator' },
      { label: `${ad} Uygulamasını Gizle`, role: 'hide' },
      { label: 'Diğerlerini Gizle', role: 'hideOthers' },
      { label: 'Tümünü Göster', role: 'unhide' },
      { type: 'separator' },
      { label: `${ad} Uygulamasından Çık`, role: 'quit' },
    ] },
    bolumler.duzen(), bolumler.git(), bolumler.gorunum(),
    { label: 'Pencere', role: 'windowMenu', submenu: [
      { label: 'Küçült', role: 'minimize' }, { label: 'Büyüt', role: 'zoom' }, { label: 'Kapat', role: 'close' },
      { type: 'separator' }, { label: 'Tümünü Öne Getir', role: 'front' },
    ] },
    { ...bolumler.yardim(), role: 'help' },
  ]);
}

/** Program DMG'nin içinden açıldıysa Uygulamalar'a taşımayı önerir; oradan çalışınca güncelleme işlemez ve DMG çıkarılınca program kapanır. */
function tasimayiOner(app) {
  if (!app.isPackaged || !process.execPath.startsWith('/Volumes/')) return;
  const secim = dialog.showMessageBoxSync({
    type: 'question', buttons: ['Uygulamalar’a Taşı', 'Şimdi Değil'], defaultId: 0, cancelId: 1,
    message: `${app.name} Uygulamalar klasörüne taşınsın mı?`,
    detail: 'Program şu anda kurulum dosyasının içinden çalışıyor. Taşınınca Uygulamalar’dan açılır ve kurulum dosyası silinebilir.',
  });
  if (secim !== 0) return;
  let hata = '';
  try { if (app.moveToApplicationsFolder()) return; } catch (e) { hata = ` (${e.message})`; }
  dialog.showErrorBox('Taşınamadı', `Programı Uygulamalar klasörüne elle sürükleyin.${hata}`);
}

function kur({ app, menu }) {
  Menu.setApplicationMenu(macMenusu(app.name, menu.bolumler));
  tasimayiOner(app);
}

module.exports = { kur };
