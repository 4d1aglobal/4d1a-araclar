# Optik okuma lisans sunucusu

Cloudflare Worker + D1. Adres: `https://optik-lisans.4d1a.workers.dev`

- **Yönetim sayfası** `/yonetim`: 4D1A parolayla girer, kurum adı, öğrenci ve bilgisayar sayısı ile bitiş tarihini yazar,
  lisans kodu alır. Uzatma, iptal ve bilgisayarları sıfırlama aynı sayfadadır. Kimse dosya ya da anahtar saklamaz.
- **Program** (`web/optik-okuma/kurum/lisans.js`): kurum kodu bir kez yazar. Program `POST /etkinlestir {kod, cihaz}` ile bu
  bilgisayara özel, en çok 45 gün geçerli imzalı belge alır; internet varken haftada bir yeniler. Uzatma ve iptal bu
  yenilemeyle ulaşır. `POST /birak {kod, cihaz}` bilgisayar hakkını geri verir.

## Gizlilik (KVKK)

Programdan yalnız lisans kodu ve rastgele cihaz kimliği gelir. Öğrenci verisi ve kâğıt gelmez. IP adresi her internet
isteğinde olduğu gibi Cloudflare'e ulaşır; hız sınırı için bir dakikalık sayaçta kullanılır, bizim tarafımızdan kaydedilmez
(istek günlüğü kapalı). Veritabanında kurum adı, sınırlar, tarihler, cihaz kimliği ve ilk/son kullanım günü durur.
Kullanıcıya açık metin: `web/gizlilik/`.

## Güvenlik

- Belge imza anahtarı D1 `ayar` tablosunda `anahtar` kaydıdır, dışarı verilmez. **Silinmez**; silinirse D1 Time Travel ile geri
  alınır. Değişirse açık kısmı `lisans.js` `PUBLIC_KEYS` listesine eklenip program yeniden yayımlanmalıdır.
- Yönetici parolası sunucuya gelmez: tarayıcı PBKDF2 (600.000 tur) ile türetir, sunucu türetilmiş değerin özetini saklar.
- Parola unutulursa: `ayar` tablosuna `kurulum` = `{"ozet": "<sha256(jeton), base64url>", "son": <ms>}` yazılır,
  `/yonetim#kur=<jeton>` bağlantısıyla yenisi belirlenir. Bağlantı bir kez çalışır ve eski oturumları kapatır.

## Kurulum

`sema.sql` D1 veritabanında çalıştırılır, `ayar` tablosuna `anahtar` = `{"ozel": <pkcs8>, "acik": <ham>}` (Ed25519, base64url)
yazılır, açık kısım `PUBLIC_KEYS`'e eklenir, `npx wrangler deploy` ile dağıtılır. Test: `tests/optik-lisans.spec.ts`
(gerçek sunucu kodu, bellekte SQLite).
