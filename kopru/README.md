# 4D1A Tarama Köprüsü (Windows)

Optik Okuma Kurum Paneli'nin (`araclar.4d1a.com/optik-okuma/kurum/`) tarayıcı cihazını doğrudan çalıştırmasını sağlayan küçük Windows programı.

- **Önce TWAIN, yedekte WIA.** Hızlı belge tarayıcılarının besleyici, çift yüz ve boş sayfa atma ayarları çoğunlukla TWAIN sürücüsündedir. TWAIN kaynağı olmayan cihazlar Windows'un yerleşik WIA altyapısıyla taranır (WIA yolunda çift yüz yok).
- TWAIN için [NTwain](https://github.com/soukoku/ntwain) (MIT) kullanılır. Hiçbir üreticinin SDK'sı, DLL'i ya da sürücüsü pakette yoktur; kurum kendi tarayıcısının sürücüsünü üreticinin sitesinden kurar.
- Program 32 bit derlenir; çoğu tarayıcının TWAIN sürücüsü 32 bittir. .NET Framework 4.8 Windows 10/11'de hazır gelir.
- Yalnızca `127.0.0.1:47115` adresinde dinler; internete bağlanmaz.
- Taranan sayfalar yalnızca bellekte tutulur, diske yazılmaz. Sayfa görüntüleri aldıktan sonra köprüden siler; alınmayanlar 30 dakikada silinir.

## Kurulum

1. `4D1A-Tarama-Kopru.zip` dosyasını bir klasöre çıkarın (ör. `Belgeler\4D1A Tarama Köprüsü`).
2. Tarayıcınızın sürücüsünü üreticinin destek sayfasından kurun. Seçenek varsa **TWAIN sürücüsünü** de kurun (ör. PaperStream IP, Epson Scan 2, Canon CaptureOnTouch / ISIS-TWAIN sürücüsü).
3. `4D1A-Tarama-Kopru.exe` dosyasını çalıştırın. Saatin yanında simgesi görünür. Menüden "Windows açılışında başlat" seçilebilir.
4. Kurum panelinde **Okuma → Tarayıcıdan tara** düğmesine basın.
   - Chrome veya Edge "yerel ağdaki cihazlara erişim" izni sorarsa **İzin ver** deyin.
   - Köprü ilk kez "Bu sayfa tarayıcıyı kullanmak istiyor" diye sorar. İsteği siz başlattıysanız **Evet** deyin. Bu eşleştirme bir kez yapılır.
5. Tarayıcı listesinden cihazı seçin. Cihaz destekliyorsa "Çift yüz tara" ve "Boş sayfaları at" seçenekleri görünür.

Önerilen ayar: 200 dpi, gri tonlama, besleyici (ADF). Formun arkası boşsa ve cihaz boş sayfa atabiliyorsa çift yüz açık kalabilir. Kurşun kalem için siyah-beyaz (eşikli) tarama önerilmez; hafif işaretler kaybolabilir.

### Windows SmartScreen

Köprü henüz kod imzalı değil. İlk açılışta "Windows bilgisayarınızı korudu" uyarısı çıkarsa **Ek bilgi → Yine de çalıştır** seçilir.

### Kurum BT'si için Chrome / Edge politikası

Chrome 142 ve sonrası, herkese açık bir sayfanın `127.0.0.1` adresine erişmesi için kullanıcıdan izin ister. Bilgisayarları merkezden yöneten kurumlar izni politikayla verebilir (Chrome 146+):

```
LoopbackNetworkAllowedForUrls = ["https://araclar.4d1a.com"]
```

Windows'ta kayıt defteri karşılığı: `HKLM\SOFTWARE\Policies\Google\Chrome\LoopbackNetworkAllowedForUrls\1 = https://araclar.4d1a.com` (Edge için `...\Policies\Microsoft\Edge\...`). Politika adını kurulu tarayıcı sürümünün politika listesinden doğrulayın.

## Köprü olmadan: klasöre tarama (ScanSnap ve diğerleri)

Köprü kurulamıyorsa ya da tarayıcının TWAIN/WIA sürücüsü yoksa, tarayıcının kendi programı taramaları bir klasöre kaydeder, kurum paneli de o klasörü izler (Chrome veya Edge gerekir).

**Ricoh/Fujitsu ScanSnap** (ScanSnap Home ile; ScanSnap TWAIN sürücüsü sunmaz, bu yüzden bu yol önerilir):

1. ScanSnap Home'u açın, **Tarama → Profil ekle**'ye basın (ScanSnap'in kendi şablonlarından "Belgeler" uygun başlangıçtır).
2. Profil adı: `Optik okuma`.
3. **Uygulama:** "Klasöre kaydet" (Save to folder). **Kayıt yeri:** ör. `Belgeler\Optik Taramalar`.
4. **Tarama ayarları:** Renk modu *Gri*, görüntü kalitesi *Daha iyi* (≈200 dpi) ya da *En iyi* (≈300 dpi), tarama yüzü kâğıda göre (*Tek yüz* ya da *Çift yüz* + "Boş sayfaları kaldır" açık), dosya biçimi *JPEG* ya da *PDF*.
5. Kayıt seçeneklerinde dosya adı olarak tarih-saat bırakılabilir; panel her yeni dosyayı bir kez okur.
6. Kurum panelinde **Okuma → Tarama klasörünü izle** ile aynı klasörü seçin. ScanSnap'in düğmesine bastıkça sayfalar okunur.

Menü adları ScanSnap Home sürümüne göre küçük farklar gösterebilir. Aynı yol, "klasöre tara" özelliği olan her tarayıcı ve fotokopi makinesinde çalışır.

## API

Her istek yalnızca `Host: 127.0.0.1:47115` (ya da `localhost:47115`) ve `Origin: https://araclar.4d1a.com` ile kabul edilir. Eşleştirmeden sonra her istek `X-Kopru-Anahtar` başlığını taşır.

| İstek | Yanıt |
|---|---|
| `GET /durum` | `{"surum":"1.1.0","eslesik":true,"cihazlar":[{"id":"twain:…","ad":"…","yol":"twain"}]}` (eşleşmemişse cihaz listesi yok) |
| `POST /eslestir` | Kullanıcı onaylarsa `{"anahtar":"…"}` |
| `POST /yetenek` gövde `{"cihaz":"…"}` | `{"besleyici":true,"cift":true,"bos":true}` |
| `POST /tara` gövde `{"cihaz":"…","dpi":200,"renk":"gri","cift":false,"bos":true}` | `{"is":"…"}` |
| `GET /is/{id}` | `{"durum":"taraniyor|bitti|hata","sayfa":3,"hata":null}` |
| `GET /is/{id}/{sıra}` | `image/jpeg` |
| `DELETE /is/{id}` | Sayfalar bellekten silinir |

Eşleşmeler kullanıcının kayıt defterinde (`HKCU\Software\4D1A\TaramaKopru\Eslesmeler`) anahtarın SHA-256 özeti olarak tutulur; tepsi menüsündeki "Sayfa eşleşmelerini sıfırla" hepsini siler.

Geliştirme: `HKCU\Software\4D1A\TaramaKopru` altında `GelistiriciModu` (DWORD) = 1 yapılırsa `http://localhost` ve `http://127.0.0.1` sayfaları da kabul edilir.

## Derleme

GitHub Actions (`.github/workflows/kopru.yml`) Windows üzerinde derler; `4D1A-Tarama-Kopru.exe`, `NTwain.dll`, yapılandırma dosyası, bu belge ve üçüncü taraf lisans metni iş yapıtı olarak yüklenir. `kopru-v*` etiketi itildiğinde zip olarak sürüm yayımlanır.

Yerelde (Windows): `dotnet build -c Release kopru/Kopru.csproj`

## Bilinen sınırlar

- Gerçek tarayıcılarla henüz denenmedi; ilk denemeler kurumun kendi cihazında yapılacak.
- WIA yolunda çift yüz tarama yok (Microsoft'un WIA Automation kitaplığındaki bilinen sorun). Çift yüz için TWAIN sürücüsü kurun.
- Yalnızca 64 bit TWAIN sürücüsü olan nadir cihazlar 32 bit köprüde görünmez; bunlar WIA ya da klasöre tarama ile kullanılır.
- Henüz kod imzası yok (OV sertifikası alınınca imzalanacak).
