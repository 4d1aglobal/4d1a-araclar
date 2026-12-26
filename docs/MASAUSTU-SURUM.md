# Masaüstü sürümü: imza, sürüm çıkarma, güncelleme

## Akış

1. `desktop/package.json` içindeki `version` artırılır, PR birleşir.
2. `masaustu-v<sürüm>` etiketi itilir. `masaustu-surum.yml` Windows ve Mac dosyalarını derler, sertifika varsa imzalar, imzayı doğrular ve **taslak** sürüm açar. Taslağı yalnızca depo yetkilileri görür.
3. Taslaktaki dosyalar indirilip denenir. Uygunsa GitHub'da **Publish release** düğmesine basılır.
4. `masaustu-yayimla.yml` kurulum dosyalarını herkese açık `4d1aglobal/4d1a-indir` deposuna koyar (`masaustu-v…` ve sabit `masaustu-guncel` sürümleri). Kurulu programlar güncellemeyi buradan alır.

3. adım yayındır ve kullanıcının onayını ister. `4d1a-indir` deposu açık kalır, deponun ve `masaustu-guncel` sürümünün adı değişmez: adres kurulu programların içinde yazılıdır. Kaynak kod deposunun gizli olması güncellemeyi etkilemez.

Hatalı sürümde: düzeltilmiş daha yüksek numaralı sürüm çıkarılır. Program eski numaraya kendiliğinden dönmez. Yeni kurulumları ve henüz güncellenmemiş bilgisayarları eski sürümde tutmak için "Masaüstü güncellemesini dağıt" işi önceki etiket seçilerek elle çalıştırılır.

## Sertifika yokken

Paketler imzasız çıkar ve sürüm notunda bu yazar. İmzasız program yeni sürümü yalnızca haber verir, indirip kurmaz. Sertifika gelince ilk imzalı sürüm **elle** kurulur, sonrakiler kendiliğinden gelir.

## Bir kez yapılacaklar

`4d1aglobal` hesabında `4d1a-indir` adlı **herkese açık** depo açılır, "Add a README file" işaretlenir (boş depoda sürüm açılamaz). İçine kod konmaz.

## Gizli değerler

GitHub → Settings → Environments → `masaustu-surum`. "Deployment branches and tags" bölümünde yalnızca `masaustu-v*` etiketine izin verin. Bilgilerin bir kısmı eksikse derleme durur, yarım imzalı sürüm çıkmaz.

| Ad | Tür | Nereden |
|---|---|---|
| `ES_USERNAME`, `ES_PASSWORD` | secret | SSL.com hesabı |
| `ES_TOTP_SECRET` | secret | eSigner'da sertifika için gösterilen gizli metin (karekodun altındaki) |
| `ES_CREDENTIAL_ID` | secret, isteğe bağlı | Hesapta birden çok sertifika varsa |
| `WIN_PUBLISHER_NAME` | **variable** | Sertifikadaki şirket adı (CN), harfi harfine |
| `APPLE_CSC_LINK` | secret | "Developer ID Application" sertifikası, .p12, base64 |
| `APPLE_CSC_KEY_PASSWORD` | secret | .p12 parolası |
| `APPLE_API_KEY_P8` | secret | App Store Connect API anahtarı, .p8 dosyasının içeriği |
| `APPLE_API_KEY_ID`, `APPLE_API_ISSUER` | secret | Aynı sayfada yazar |
| `INDIR_TOKEN` | secret | GitHub fine-grained token; yalnızca `4d1a-indir` deposu, Contents: Read and write. Süresi dolunca yenilenir |

Değerler sohbete yazılmaz, doğrudan GitHub'a girilir.

`WIN_PUBLISHER_NAME` kurulu programların içine yazılır; güncelleme bu ada göre doğrulanır. Sertifika yenilenirken şirket adı değişirse eski kurulumlar güncellemeyi reddeder. Böyle bir durumda önce iki adı da kabul eden bir ara sürüm çıkarılır.

## Dosyalar

- `desktop/imza/surum-ayari.js`: ortak paketleme ayarına imzayı ve güncelleme adresini ekler
- `desktop/imza/windows-imzala.js`: her `.exe` için eSigner ile imza. Yalnızca dosya özeti gönderilir
- `desktop/imza/arac-indir.js`: imza aracını sabit sürüm ve özetle indirir
- `desktop/imza/dogrula.ps1`, `desktop/imza/dogrula.sh`: çıkan dosyaların imzasını denetler
- `desktop/imza/surum-json.js`: indirme sayfasının okuduğu `surum.json`
- `desktop/src/guncelleme.js`: programın içindeki güncelleme. İlk açılışta izin ister, okumayı bölmez, bilgisayarı tanıtan kimlik göndermez
