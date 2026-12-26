// Sayfaya yalnızca programın içinde çalıştığını ve sürümünü bildirir. Sayfanın Node'a ya da dosya sistemine erişimi yoktur.
const { contextBridge } = require('electron');
const surum = (process.argv.find((a) => a.startsWith('--optik-surum=')) || '').split('=')[1] || '';
contextBridge.exposeInMainWorld('masaustu', { surum, platform: process.platform });
