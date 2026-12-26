// Tarayıcı ayarı denemesi, karar bölümü (saf, DOM kullanmaz): bir iki kâğıdın ölçümünden sade Türkçe öneri çıkarır.
// Okuma motorunun ölçümlerini (r.kalite) ve görüntünün kendi bilgisini kullanır; okumayı değiştirmez.
// Eşikler sahte (bilgisayarda üretilmiş) taramalarla seçildi; "uygun" sonucu okuma doğruluğu garantisi değildir.
import { project } from '../logic.js';

export const DPI = { kotu: 130, az: 180, cok: 450 };
export const EGIM = { az: 2, kotu: 5 };
export const KONTRAST = { kotu: 90, az: 130 };

/** Piksel özeti. g: gri değerler. ara: siyah ile beyaz arasındaki tonların payı, beyaz: kâğıt tonu, siyah: baskının tonu, dolu: kâğıttan belirgin koyu piksel payı. */
export function toneStats(g) {
  const h = new Float64Array(256); for (let i = 0; i < g.length; i++) h[g[i]]++;
  const n = g.length || 1, sum = (a, b) => { let s = 0; for (let v = a; v <= b; v++) s += h[v]; return s / n; };
  let c = 0, beyaz = 255; for (let v = 255; v >= 0; v--) { c += h[v]; if (c >= n * 0.3) { beyaz = v; break; } }
  let siyah = 0; c = 0; for (let v = 0; v < 256; v++) { c += h[v]; if (c >= n * 0.003) { siyah = v; break; } }
  return { ara: sum(24, 231), beyaz, siyah, dolu: sum(0, Math.max(0, beyaz - 40)) };
}

/** Kâğıdın tarayıcıdaki eğikliği (derece, 0–45). Ters ya da yan konmuş kâğıt eğik sayılmaz. */
export function skewOf(H) {
  const a = project(H, 0, 0), b = project(H, 100, 0), d = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI) % 90;
  return Math.min(d, 90 - d);
}

/** Kendi formumuzda gerçek çözünürlük: 100 mm'nin kaç piksel tuttuğu. scale: özgün görüntü / okunan kanvas. */
export function dpiOf(H, scale) {
  const a = project(H, 50, 148), b = project(H, 150, 148);
  return Math.hypot(b[0] - a[0], b[1] - a[1]) / 100 * 25.4 * scale;
}

/** Okunan cevaplardan işaret sayıları. */
export function markStats(answers) {
  const m = { isaretli: 0, soluk: 0, supheli: 0 };
  for (const a of answers || []) {
    if (a.st === 'ok' && a.pick >= 0) m.isaretli++;
    if (a.st === 'supheli') { m.supheli++; if (a.why === 'soluk') m.soluk++; }
  }
  return m;
}

const GRI = 'Tarayıcı programında "renk" ya da "görüntü türü" ayarını "gri tonlama" (Grayscale) yapın.';
const SEV = { kotu: 3, dikkat: 2, bilgi: 1, tamam: 0 };

/**
 * Tek sayfanın bulguları: [{ id, d: 'tamam'|'bilgi'|'dikkat'|'kotu', ne, yap }].
 * p: { ok, error, bos, dpi, sb, ara, kompakt, vektor, kontrast, beyaz, egim, kayma, isaretli, soluk }
 */
export function judgePage(p) {
  const out = [], add = (id, d, ne, yap) => out.push({ id, d, ne, yap: yap || '' });
  if (p.bos) { add('bos', 'bilgi', 'Bu sayfa boş; büyük olasılıkla kâğıdın arka yüzü.', 'Kâğıtların arkası boşsa tek yüz tarayın ya da "boş sayfaları at" ayarını açın.'); return out; }
  if (!p.ok) add('okuma', 'kotu', `Kâğıt okunamadı. ${p.error || ''}`.trim(), 'Kâğıdı düz yerleştirin, dört köşesi de görünsün. Doğru sınavı seçtiğinizden emin olun; aşağıda başka bir sorun yazıyorsa önce onu düzeltin.');

  if (p.vektor) add('renk', 'bilgi', 'Bu PDF taranmış bir görüntü içermiyor; tarayıcı ayarı ölçülemedi.', 'Doldurulmuş kâğıdı tarayıcıdan geçirip o dosyayı deneyin.');
  else if (p.kompakt) add('renk', p.sb ? 'kotu' : 'dikkat', 'Dosya "kompakt" ya da "yüksek sıkıştırmalı" PDF olarak kaydedilmiş; açık işaretler kaybolabilir.', 'Tarayıcıda kompakt PDF ya da yüksek sıkıştırma seçeneğini kapatın, normal PDF ya da JPG seçin.');
  else if (p.sb) add('renk', 'kotu', 'Tarama siyah beyaz yapılmış. Açık kurşun kalem işaretleri görüntüden silinir ve program bunu her zaman fark edemez.', GRI);
  else if (p.ara == null) add('renk', 'dikkat', 'Dosyanın renk ayarı anlaşılamadı.', 'Tarayıcıda gri tonlamanın seçili olduğuna bakın ya da JPG olarak tarayıp yeniden deneyin.');
  else add('renk', 'tamam', 'Renk ayarı uygun: ara tonlar korunmuş.');

  if (p.dpi) {
    const n = [100, 150, 200, 240, 300, 400, 600].find((x) => Math.abs(p.dpi / x - 1) < 0.04) || Math.round(p.dpi / 10) * 10, t = `Çözünürlük yaklaşık ${n} dpi`;
    if (p.dpi < DPI.kotu) add('dpi', 'kotu', `${t}; çok düşük.`, 'Tarayıcıda çözünürlüğü 200 dpi yapın.');
    else if (p.dpi < DPI.az) add('dpi', 'dikkat', `${t}; biraz düşük.`, 'Tarayıcıda çözünürlüğü 200 dpi yapın.');
    else if (p.dpi > DPI.cok) add('dpi', 'bilgi', `${t}; gereğinden yüksek.`, '200–300 dpi yeterlidir; tarama hızlanır, dosya küçülür.');
    else add('dpi', 'tamam', `${t}; uygun.`);
  }

  if (p.kontrast != null) {
    const koyu = p.beyaz != null && p.beyaz < 170;
    const yap = koyu ? 'Tarayıcıda parlaklığı bir iki kademe artırın.' : 'Tarayıcıda koyuluğu (yoğunluk) ya da karşıtlığı bir iki kademe artırın; toner tasarrufu açıksa kapatın. Form soluk basılmışsa yeniden basın.';
    if (p.kontrast < KONTRAST.kotu) add('ton', 'kotu', koyu ? 'Tarama çok koyu; kâğıt gri çıkmış.' : 'Tarama çok soluk.', yap);
    else if (p.kontrast < KONTRAST.az || koyu) add('ton', 'dikkat', koyu ? 'Tarama biraz koyu; kâğıt gri çıkmış.' : 'Tarama biraz soluk.', yap);
    else add('ton', 'tamam', 'Koyuluk uygun: baskı ile kâğıt iyi ayrılıyor.');
  }

  if (p.egim != null) {
    const t = `Kâğıt ${p.egim.toLocaleString('tr-TR', { maximumFractionDigits: 1 })}° eğik geçmiş`;
    const yap = 'Kâğıt besleyicinin yan kılavuzlarını kâğıda dayayın, desteyi düzeltip yeniden koyun.';
    if (p.egim >= EGIM.kotu) add('egim', 'kotu', `${t}.`, yap);
    else if (p.egim >= EGIM.az) add('egim', 'dikkat', `${t}.`, yap);
    else add('egim', 'tamam', 'Kâğıt düz geçmiş.');
  }
  if (p.kayma >= 1.2) add('kayma', 'dikkat', 'Kâğıt kıvrık, buruşuk ya da tarayıcıdan geçerken kaymış.', 'Kâğıdı düzeltip yeniden deneyin. Yine olursa besleyici silindirlerini temizleyin ve daha az kâğıt koyun.');

  if (p.ok && p.isaretli != null) {
    const dolu = p.isaretli + p.soluk;
    if (dolu < 5) add('isaret', 'dikkat', 'Kâğıtta çok az işaret var; kurşun kalemin görünüp görünmediği anlaşılamadı.', 'Kurşun kalemle doldurulmuş bir kâğıtla deneyin.');
    else if (p.soluk >= 3 && p.soluk >= dolu * 0.15) add('isaret', 'dikkat', `${p.soluk} soruda işaret soluk çıkmış.`, 'Tarayıcıda koyuluğu bir kademe artırın; "arka planı temizle" ya da "beyazı temizle" ayarı açıksa kapatın. Öğrenciler HB ya da daha yumuşak kalemle, yuvarlağın içini doldurarak işaretlesin.');
    else add('isaret', 'tamam', `İşaretler seçiliyor (${p.isaretli} soru).`);
  }
  return out;
}

/** Sayfaların bulgularını birleştirir: her başlıkta en ağır olan kalır. Döner: { durum, baslik, bulgular: [{…, sayfalar}] } */
export function judge(pages) {
  const by = new Map();
  pages.forEach((p, i) => {
    for (const f of judgePage(p)) {
      const o = by.get(f.id);
      if (!o || SEV[f.d] > SEV[o.d]) by.set(f.id, { ...f, sayfalar: [i + 1] });
      else if (SEV[f.d] === SEV[o.d]) o.sayfalar.push(i + 1);
    }
  });
  const bulgular = [...by.values()].sort((a, b) => SEV[b.d] - SEV[a.d]);
  const dolu = pages.filter((p) => !p.bos);
  const durum = !dolu.length ? 'dikkat' : bulgular.some((f) => f.d === 'kotu') ? 'kotu' : bulgular.some((f) => f.d === 'dikkat') || dolu.some((p) => p.vektor) ? 'dikkat' : 'tamam';
  const baslik = !dolu.length ? 'Dosyada dolu kâğıt bulunamadı.' : durum === 'kotu' ? 'Desteyi taramadan önce ayarı düzeltin.' : durum === 'dikkat' ? 'Taranabilir, ama önce şunlara bakın.' : 'Tarayıcı ayarında sorun görünmüyor.';
  return { durum, baslik, bulgular };
}
