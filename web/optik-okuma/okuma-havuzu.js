// Büyük yığınların okunması: sayfalar işlemci çekirdeklerine dağıtılır, sonuçlar taranma sırasıyla kaydedilir.
// İşçi başlatılamazsa (eski tarayıcı) aynı okuma ana ekranda yapılır; sonuç değişmez. Hiçbir veri ağa gitmez.
import { readCanvas, readTemplateCanvas, canvasOfImage, eachPage, openError } from './okuyucu.js';

const BOSTA = 30000; // bu kadar süre iş gelmezse işçiler kapatılıp bellek boşaltılır (ms)
const cekirdek = () => Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 2) - 1, (navigator.deviceMemory || 8) <= 4 ? 2 : 6));
let isciler = null, kurulum = null, kapat = 0, no = 0;
const bekleyen = [];

function kur() {
  if (kurulum) return kurulum;
  kurulum = Promise.all(Array.from({ length: cekirdek() }, () => new Promise((tamam) => {
    let w; try { w = new Worker(new URL('./okuma-iscisi.js', import.meta.url), { type: 'module' }); } catch { tamam(null); return; }
    const vazgec = () => { clearTimeout(t); w.terminate(); tamam(null); }, t = setTimeout(vazgec, 10000);
    w.onerror = (e) => { e.preventDefault(); vazgec(); };
    w.onmessage = (e) => { if (!e.data.hazir) { vazgec(); return; } clearTimeout(t); tamam({ w, is: null }); };
  }))).then((l) => {
    isciler = l.filter(Boolean);
    for (const i of isciler) {
      i.w.onmessage = (e) => { const is = i.is; i.is = null; dagit(); if (is) is.tamam(e.data); };
      // çöken işçi (ör. bellek yetmedi) listeden çıkar; elindeki sayfa ana ekranda yeniden okunur
      i.w.onerror = i.w.onmessageerror = (e) => { if (e.preventDefault) e.preventDefault(); const is = i.is; i.is = null; i.w.terminate(); isciler = isciler.filter((x) => x !== i); if (is) is.tamam({ coktu: true }); if (!isciler.length) for (const b of bekleyen.splice(0)) b.tamam({ coktu: true }); else dagit(); };
    }
    return isciler.length;
  });
  return kurulum;
}
function dagit() {
  clearTimeout(kapat);
  for (const i of isciler) {
    if (i.is || !bekleyen.length) continue;
    i.is = bekleyen.shift(); i.w.postMessage(i.is.veri, i.is.veri.px ? [i.is.veri.px.buffer] : []);
  }
  if (isciler.every((i) => !i.is)) kapat = setTimeout(() => { for (const i of isciler) i.w.terminate(); isciler = null; kurulum = null; }, BOSTA);
}

/**
 * Bir sayfayı okur. kaynak: kanvas ya da resim dosyası (Blob). sablon: yayınevi formu (yoksa kendi formumuz),
 * ayar: readCanvas'ın yedek form ayarı, enBuyuk: verilirse saklanacak küçük görüntünün genişliği (s.kucuk).
 * Döner: readCanvas / readTemplateCanvas ile aynı sonuç. Resim açılamazsa hata fırlatır.
 */
export async function readSheet(kaynak, { sablon = null, ayar = null, enBuyuk = 0 } = {}) {
  const blob = kaynak instanceof Blob ? kaynak : null;
  if (await kur() && isciler && isciler.length) {
    const veri = { id: ++no, sablon, secenek: { ayar, enBuyuk } };
    if (blob) veri.blob = blob;
    else Object.assign(veri, { px: kaynak.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, kaynak.width, kaynak.height).data, w: kaynak.width, h: kaynak.height });
    const y = await new Promise((tamam) => { bekleyen.push({ veri, tamam }); dagit(); });
    if (y.acilmadi) throw openError(blob.name || 'Resim');
    if (y.hata) throw new Error(y.hata);
    if (!y.coktu) { y.s.img = URL.createObjectURL(y.resim); if (y.kucuk) y.s.kucuk = y.kucuk; return y.s; }
  }
  let c = kaynak;
  if (blob) { try { c = await canvasOfImage(blob); } catch { throw openError(blob.name || 'Resim'); } }
  return sablon ? readTemplateCanvas(c, sablon) : readCanvas(c, ayar);
}

/**
 * Dosyaları sırayla açar, sayfaları aynı anda okutur, sonuçları sırayla kaydettirir. Bellekte yalnızca birkaç sayfa durur.
 * oku(kaynak) → söz; kaydet(okuma, etiket, bilgi) (bilgi: { sayfa, toplam, dosya, dosyaSayisi }); dur(): true ise yeni dosyaya geçilmez.
 * Bir sayfada hata çıkarsa o dosyanın kalanı atlanır, öteki dosyalar okunur. Döner: hata metinleri.
 */
export async function readBatch(files, { oku, kaydet, dur = () => false }) {
  const n = await kur(), pencere = n ? 2 * n : 1, acik = [], hatalar = [];
  let son = Promise.resolve();
  for (const [i, f] of files.entries()) {
    if (dur()) break;
    const D = { hata: null };
    const ekle = (is, etiket, sayfa, toplam) => {
      is.catch(() => {}); // hata aşağıda, sırası gelince ele alınır
      son = son.then(() => (D.hata ? null : is)).then((s) => (D.hata ? null : kaydet(s, etiket, { sayfa, toplam, dosya: i + 1, dosyaSayisi: files.length })))
        .catch((err) => { if (!D.hata) { D.hata = err; hatalar.push(err.message); } });
      acik.push(son);
    };
    const yer = async () => { while (acik.length >= pencere) await acik.shift(); };
    await yer(); if (dur()) break;
    try {
      if (!isPdf(f)) ekle(oku(f), f.name, 1, 1);
      else await eachPage(f, async (c, etiket, p, toplam) => { if (D.hata) throw D.hata; const is = oku(c); ekle(is, etiket, p, toplam); await yer(); });
    } catch (err) { if (err !== D.hata) { D.hata = D.hata || err; await son; hatalar.push(err.message); } }
  }
  await son;
  return [...new Set(hatalar)];
}
const isPdf = (f) => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name);

/** Kalan süre: "yaklaşık 3 dk kaldı". İlk birkaç sayfada ve kısa işlerde boş döner. */
export function kalanSure(basladi, biten, toplam, simdi = Date.now()) {
  if (biten < 8 || toplam - biten < 1) return '';
  const sn = (simdi - basladi) / biten * (toplam - biten) / 1000;
  return sn < 10 ? '' : sn < 60 ? `yaklaşık ${Math.ceil(sn / 10) * 10} sn kaldı` : `yaklaşık ${Math.ceil(sn / 60)} dk kaldı`;
}
