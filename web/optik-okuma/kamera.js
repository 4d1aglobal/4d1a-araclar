// Telefon ya da bilgisayar kamerasıyla okuma: görüntüde dört köşe işareti bulununca kâğıt kendiliğinden çekilir.
// Görüntü cihazdan çıkmaz.
import * as O from './logic.js';
import { makeCanvas } from './form.js';
import { grayOf } from './okuyucu.js';

/** Netlik ölçüsü: küçültülmüş gri görüntüde Laplace değerlerinin varyansı (bulanık karede düşük). */
export function sharpness(g, w, h) {
  const st = Math.max(1, Math.floor(Math.min(w, h) / 400));
  let n = 0, s = 0, s2 = 0;
  for (let y = st; y < h - st; y += st) for (let x = st; x < w - st; x += st) {
    const i = y * w + x, v = 4 * g[i] - g[i - st] - g[i + st] - g[i - st * w] - g[i + st * w];
    s += v; s2 += v * v; n++;
  }
  return n ? s2 / n - (s / n) ** 2 : 0;
}
/** Kâğıdın görüntüdeki dört köşesi (düzeltme matrisinden). */
function corners(H) { return [[0, 0], [O.PW, 0], [O.PW, O.PH], [0, O.PH]].map(([x, y]) => O.project(H, x, y)); }
/** İki karede kâğıt aynı yerde mi: köşelerin en büyük kayması görüntü genişliğinin %tol'undan az. */
export function steady(a, b, w, tol = 0.012) {
  if (!a || !b) return false;
  let m = 0; for (let i = 0; i < 4; i++) m = Math.max(m, Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1]));
  return m < w * tol;
}

/**
 * Kamerayı video öğesinde başlatır. onSheet(canvas) her yeni kâğıtta çağrılır.
 * Kâğıt kadrajda sabit durana kadar beklenir (üst üste iki karede aynı yerde), bunlardan daha net olan kare okunur.
 * Aynı kâğıdın tekrar çekilmemesi için kâğıt kadrajdan çıkana kadar yeni çekim yapılmaz.
 * onState: 'ara' | 'sabit' (kâğıt görüldü, sabit tutulması bekleniyor) | 'cekildi' | 'bekle' | 'hazir' | 'bulanik'.
 * Döner: { stop(), snap(), hasTorch, torch(on) }.
 */
export async function startCamera(video, { onSheet, onState, interval = 350 } = {}) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Bu tarayıcı kameraya erişemiyor.');
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
  video.srcObject = stream; video.setAttribute('playsinline', ''); video.muted = true; await video.play();
  const track = stream.getVideoTracks()[0];
  const caps = track && track.getCapabilities ? track.getCapabilities() : {};
  let timer = null, armed = true, busy = false, stopped = false, prev = null, blurry = 0;
  const state = (s) => { if (onState) onState(s); };
  const grab = () => {
    const w = video.videoWidth, h = video.videoHeight; if (!w || !h) return null;
    const sc = Math.min(1, 1800 / Math.max(w, h)), c = makeCanvas(Math.round(w * sc), Math.round(h * sc));
    c.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0, c.width, c.height);
    return c;
  };
  const shoot = async (c) => {
    armed = false; prev = null; blurry = 0; state('cekildi');
    try { if (navigator.vibrate) navigator.vibrate(60); } catch { /* titreşim yok */ }
    await onSheet(c);
  };
  const tickFn = async () => {
    if (busy || stopped) return; busy = true;
    try {
      const c = grab(); if (!c) return;
      const g = grayOf(c), r = O.readPage(g, c.width, c.height, null), seen = r.ok && r.cfgOk;
      if (!seen) { prev = null; if (!armed) { armed = true; state('hazir'); } else state('ara'); return; }
      if (!armed) { state('bekle'); return; }
      const cur = { c, k: corners(r.H), sh: sharpness(g, c.width, c.height) };
      if (prev && steady(prev.k, cur.k, c.width)) {
        const best = cur.sh >= prev.sh ? cur : prev;
        // çok bulanık kare: birkaç deneme daha beklenir, yine düzelmezse en iyisiyle devam edilir
        if (best.sh < 30 && blurry < 4) { blurry++; prev = best; state('bulanik'); return; }
        await shoot(best.c);
      } else { prev = cur; state('sabit'); }
    } finally { busy = false; }
  };
  timer = setInterval(tickFn, interval);
  return {
    hasTorch: !!caps.torch,
    async torch(on) { if (caps.torch) await track.applyConstraints({ advanced: [{ torch: !!on }] }); },
    stop() { stopped = true; clearInterval(timer); stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; },
    async snap() { const c = grab(); if (c) { armed = false; prev = null; await onSheet(c); } },
  };
}
