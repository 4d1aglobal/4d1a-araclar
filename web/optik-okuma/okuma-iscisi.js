// Okuma işçisi: sayfayı ana ekrandan ayrı bir iş parçacığında okur. okuma-havuzu.js başlatır.
// Okuma kodu ana ekrandakiyle aynıdır (okuyucu.js); hiçbir veri ağa gitmez.
import { grayFromPixels, readPixels, readTemplatePixels, canvasOfImage, izOf } from './okuyucu.js';

self.onmessage = async (e) => {
  const { id, blob, px, w, h, sablon, secenek } = e.data;
  try {
    let c = null, d = px, W = w, H = h;
    if (blob) {
      try { c = await canvasOfImage(blob); } catch { self.postMessage({ id, acilmadi: true }); return; }
      W = c.width; H = c.height; d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    } else {
      c = new OffscreenCanvas(W, H); c.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(d, W, H), 0, 0);
    }
    const s = sablon ? await readTemplatePixels(d, W, H, sablon) : await readPixels(grayFromPixels(d, W, H), W, H, secenek.ayar);
    s.iz = izOf(d, W, H);
    const resim = await c.convertToBlob({ type: 'image/jpeg', quality: 0.72 });
    let kucuk = null;
    if (s.ok && secenek.enBuyuk) { // itiraz için saklanacak küçük görüntü
      const k = Math.min(1, secenek.enBuyuk / W), t = new OffscreenCanvas(Math.round(W * k), Math.round(H * k));
      t.getContext('2d').drawImage(c, 0, 0, t.width, t.height); kucuk = await t.convertToBlob({ type: 'image/jpeg', quality: 0.72 });
    }
    self.postMessage({ id, s, resim, kucuk });
  } catch (err) { self.postMessage({ id, hata: String((err && err.message) || err) }); }
};
// işçi kurulabildi mi? (eski tarayıcıda OffscreenCanvas yoktur; o zaman ana ekranda okunur)
let hazir = false;
try { hazir = !!new OffscreenCanvas(1, 1).getContext('2d'); } catch { /* desteklenmiyor */ }
self.postMessage({ hazir });
