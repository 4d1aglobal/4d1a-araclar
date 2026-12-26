// Sayfaya yalnızca programın içinde çalıştığını ve sürümünü bildirir. Sayfanın Node'a ya da dosya sistemine erişimi yoktur.
const { contextBridge } = require('electron');
const surum = (process.argv.find((a) => a.startsWith('--optik-surum=')) || '').split('=')[1] || '';
contextBridge.exposeInMainWorld('masaustu', { surum, platform: process.platform });

// Programda olmayan sayfaların bağlantıları yeni pencere isteğine çevrilir (ana süreç onları sistem tarayıcısında açar);
// yoksa okunan kâğıtlar varken gereksiz yere "kaydedilmemiş işiniz var" sorulurdu.
window.addEventListener('click', (e) => {
  const a = e.target instanceof Element && e.target.closest('a[href]');
  if (!a || a.hasAttribute('download')) return;
  if (/^https?:$/.test(a.protocol) || (a.protocol === 'app:' && !a.pathname.startsWith('/optik-okuma/'))) a.target = '_blank';
}, true);
