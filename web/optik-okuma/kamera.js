// Telefon ya da bilgisayar kamerasıyla okuma: görüntüde dört köşe işareti bulununca kâğıt kendiliğinden çekilir.
// Görüntü cihazdan çıkmaz.
import * as O from './logic.js';
import { makeCanvas } from './form.js';
import { grayOf } from './okuyucu.js';

/**
 * Kamerayı video öğesinde başlatır. onSheet(canvas) her yeni kâğıtta çağrılır.
 * Aynı kâğıdın tekrar çekilmemesi için kâğıt kadrajdan çıkana kadar yeni çekim yapılmaz.
 * Döner: { stop(), snap() }.
 */
export async function startCamera(video, { onSheet, onState } = {}) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Bu tarayıcı kameraya erişemiyor.');
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
  video.srcObject = stream; video.setAttribute('playsinline', ''); video.muted = true; await video.play();
  let timer = null, armed = true, busy = false, stopped = false;
  const grab = () => {
    const w = video.videoWidth, h = video.videoHeight; if (!w || !h) return null;
    const sc = Math.min(1, 1800 / Math.max(w, h)), c = makeCanvas(Math.round(w * sc), Math.round(h * sc));
    c.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0, c.width, c.height);
    return c;
  };
  const tickFn = async () => {
    if (busy || stopped) return; busy = true;
    try {
      const c = grab(); if (!c) return;
      const r = O.readPage(grayOf(c), c.width, c.height, null);
      const seen = r.ok && r.cfgOk;
      if (seen && armed) { armed = false; if (onState) onState('cekildi'); await onSheet(c); }
      else if (!seen && !armed) { armed = true; if (onState) onState('hazir'); }
      else if (onState) onState(seen ? 'bekle' : 'ara');
    } finally { busy = false; }
  };
  timer = setInterval(tickFn, 500);
  return {
    stop() { stopped = true; clearInterval(timer); stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; },
    async snap() { const c = grab(); if (c) await onSheet(c); },
  };
}
