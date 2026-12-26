# Optik okuma bilgi bankası: arama ve yapay zekâ görünürlüğü kuralları

Dosya: `web/optik-okuma/bilgi/<kisa-ad>/index.html`. Kısa ad küçük harf, Türkçe karaktersiz, tireli, en çok 6 sözcük.
Kaynak `scripts/optik-bilgi/makaleler/<kisa-ad>.html`; sayfayı `scripts/optik-bilgi/derle.mjs` üretir, ardından `seo.mjs` çalışır.
Yazar yalnızca **görünen sayfayı** yazar. Yapısal veri (Article, BreadcrumbList, FAQPage, HowTo), Open Graph etiketleri,
site haritası ve `llms.txt` `node scripts/optik-bilgi/seo.mjs` ile sayfadan üretilir; elle JSON-LD yazmayın.
Kendi sayfanızı denetleyin: `node scripts/optik-bilgi/seo.mjs --denetle <kisa-ad>`

## 1. Başlık ve açıklama
- `<title>`: 30–65 karakter; aranan ifade başta; her sayfada farklı. Sonuna marka eklemeyin.
- `<meta name="description">`: 110–160 karakter; sorunun cevabını söyler, "bu yazıda" diye başlamaz.
- `<link rel="canonical" href="https://araclar.4d1a.com/optik-okuma/bilgi/<kisa-ad>/">`
- Tek `<h1>`: kullanıcının sorduğu soru ya da aradığı ifade. `<h2>`ler de olabildiğince gerçek soru olur.

## 2. Alıntılanabilir özet (sayfanın en önemli yeri)
- `<h1>`den hemen sonra `<p class="lead">`: 30–70 sözcük. **İlk cümle sorunun doğrudan cevabıdır** ve tek başına okununca
  anlaşılır ("Optik form, … kâğıttır." gibi; "bu", "yukarıdaki" ile başlamaz).
- Ardından `<section class="bb-kisa"><h2>Kısa cevap</h2><ul>…</ul></section>`: 3–6 madde, her biri tek cümlelik tam bilgi.
- Her `<h2>`nin ilk cümlesi o başlığın cevabıdır; açıklama sonra gelir.
- Karşılaştırma tabloyla, sıra gerektiren iş `<ol>` ile verilir.

## 3. Zorunlu işaretler (üretici bunları okur; şablonun ya da derleyicinin eklediğini yazar eklemez)
- Konum: `<ol class="ba-crumb" aria-label="Konum"><li><a href="../../../">Araçlar</a></li><li><a href="../../">Optik Okuma</a></li><li><a href="../">Bilgi Bankası</a></li></ol>`
- Tarih: `<p class="bb-meta">Son güncelleme: <time datetime="2026-12-26">26 Aralık 2026</time></p>`
- SSS: `<details><summary>Soru?</summary><p>Cevap.</p></details>`; en az 4 soru, soru işaretiyle biter, cevap 15–80 sözcük ve
  bağımsız okunur.
- Yalnız gerçekten adım adım yapılan iş varsa: `<ol class="bb-adim" data-ad="İşin adı"><li><strong>Adım adı.</strong> Açıklama.</li>…</ol>`; sayfada en çok bir tane.
- Kaynak: `<ul class="bb-src"><li><a href="https://…">Kurum: sayfa adı</a></li></ul>`; yalnız açıp gördüğünüz resmî sayfalar.
- Aynı bilgi bankasından en az 2 ilgili makaleye, bir de `../../` (Optik Okuma) sayfasına anlamlı bağlantı metniyle bağlantı.

## 4. İçerik
- En az 700 sözcük, konuya özel ve özgün; aynı soruya iki sayfa açılmaz.
- Rakip marka adı yok. Okuma doğruluğu, hız, hata oranı ya da kullanıcı sayısı iddiası yok. Uydurma sayı, alıntı, yorum, puan yok.
- Sayı ve kural (soru sayısı, süre, katsayı) resmî kaynakla verilir; kaynak yoksa yazılmaz.
- Programın bugün yayında olmadığını unutmayın: "hemen deneyin", "ücretsiz" gibi söz vermeyin. "4D1A Optik Okuma" deyin.
- JavaScript olmadan metnin tamamı görünür olmalı.
