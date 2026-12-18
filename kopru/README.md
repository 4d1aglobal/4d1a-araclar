# 4D1A Tarama Köprüsü (Windows)

Optik Okuma Kurum Paneli'nin (`araclar.4d1a.com/optik-okuma/kurum/`) tarayıcı cihazını doğrudan çalıştırmasını sağlayan küçük Windows programı.

- Windows'un yerleşik tarama altyapısını (WIA) kullanır; ek kütüphane yok. .NET Framework 4.8 Windows 10/11'de hazır gelir, kurulum gerekmez.
- Yalnızca `127.0.0.1:47115` adresinde dinler; internete bağlanmaz.
- Yalnızca `https://araclar.4d1a.com` ve yerel geliştirme adreslerinden (`http://localhost`, `http://127.0.0.1`) gelen isteklere yanıt verir.
- Taranan sayfalar bellekte tutulur; 30 dakika sonra silinir, diske yazılmaz.
- Sistem tepsisinde çalışır; menüden "Windows açılışında başlat" seçilebilir.

## API

| İstek | Yanıt |
|---|---|
| `GET /durum` | `{"surum":"1.0.0","cihazlar":[{"id":"…","ad":"…"}]}` |
| `POST /tara` gövde `{"cihaz":"…","dpi":200,"renk":"gri","cift":false}` | `{"is":"…"}` |
| `GET /is/{id}` | `{"durum":"taraniyor|bitti|hata","sayfa":3,"hata":null}` |
| `GET /is/{id}/{sıra}` | `image/jpeg` |

Besleyici (ADF) varsa kâğıtlar bitene kadar taranır; yoksa camdan tek sayfa alınır.

## Derleme

GitHub Actions (`.github/workflows/kopru.yml`) Windows üzerinde derler ve `4D1A-Tarama-Kopru.exe` dosyasını iş yapıtı olarak yükler. `kopru-v*` etiketi itildiğinde sürüm olarak yayımlar.

Yerelde (Windows): `dotnet build -c Release kopru/Kopru.csproj`

## Bilinen sınırlar

- Yalnızca WIA sürücüsü olan cihazlar görünür (çoğu tarayıcı ve çok işlevli yazıcı). Yalnızca TWAIN sürücüsü olan cihazlarda kurum panelindeki "Tarama klasörünü izle" yolunu kullanın.
- Chrome ve Edge, herkese açık bir sayfanın yerel adrese erişmesi için kullanıcıdan bir kez "yerel ağ erişimi" izni isteyebilir.
- Henüz kod imzası yok; Windows SmartScreen ilk açılışta uyarı gösterebilir.
