# Optik okuma kurum lisansı

Kurum paneli (`web/optik-okuma/kurum/`) lisansı sunucusuz doğrular: 4D1A, Ed25519 özel anahtarıyla küçük bir
`.lisans` dosyası imzalar; panel imzayı tarayıcının WebCrypto altyapısıyla bilgisayarda denetler.

- `imzala.html`: çevrimdışı imzalama aracı. Bilgisayarda çift tıklayıp açılır (Chrome/Edge). Yayına çıkmaz (`web/` dışında).
  1. İlk kullanımda "Yeni anahtar çifti üret": özel anahtar dosyası indirilir, açık anahtar ekranda görünür.
  2. Açık anahtar `web/optik-okuma/kurum/lisans.js` içindeki `PUBLIC_KEYS` listesine eklenir (yayın gerekir).
  3. Her satışta özel anahtar dosyası açılır, kurum bilgileri girilir, `.lisans` dosyası kuruma gönderilir.
- Özel anahtar depoya, proje dosyalarına ya da e-postaya **konmaz**.
- Lisans içeriği: lisans no, kurum adı, öğrenci sınırı, paket, başlangıç ve bitiş tarihi. Kişisel veri yok.
- Anahtar değişirse eski açık anahtar listede bırakılır; eski lisanslar süreleri bitene kadar geçerli kalır.
- Deneme sınırı `web/optik-okuma/erisim.js` içindedir: lisanssız 100 kâğıt (`TRIAL_SHEETS`), tek sınav sayfası ve kurum paneli ortak kullanır.
  `PUBLIC_KEYS` boşken sınır uygulanmaz. Sınır tarayıcıda tutulur; tarayıcı verisini silen ya da kodu değiştiren biri aşabilir.
