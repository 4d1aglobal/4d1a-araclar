# 4D1A Tarama Köprüsü (Mac)

Windows köprüsünün (`kopru/`) Mac karşılığı. Bağlı tarayıcıdan besleyicideki kâğıtları seri olarak tarayıp optik okuma kurum paneline verir. Protokolü Windows köprüsüyle aynıdır; `web/optik-okuma/kopru.js` iki sistemde de değişmeden çalışır.

- Tarayıcıya macOS'un yerleşik **ImageCaptureCore** altyapısıyla bağlanır ("Görüntü Yakalama" uygulamasının kullandığı). USB tarayıcıları, ağdaki AirScan/eSCL cihazları ve üreticinin kurduğu Mac (ICA) sürücüleri buradan görünür. Yalnızca TWAIN sunan sürücüler görünmez.
- Pakette üretici sürücüsü, DLL'i, SDK'sı ya da üçüncü taraf kitaplık yoktur.
- Yalnızca `127.0.0.1:47115` adresinde dinler. Sayfalar bellekte tutulur, diske yazılmaz; alınınca silinir, alınmayan 30 dakikada silinir.
- macOS 13 ve sonrası, Apple işlemcili ve Intel Mac.

**Bir tarayıcı görünecek mi?** Görüntü Yakalama uygulamasını açın. Cihaz orada listeleniyorsa köprüde de görünmesi beklenir. Listelenmiyorsa üreticinin Mac sürücüsü kurulur; sürücüsü olmayan modellerde (ör. ScanSnap) tarayıcının kendi programıyla klasöre kaydedilip klasör panelde izletilir.

## Çalışma biçimleri

1. **Kurulu programın içinde** (`desktop/`): program köprüyü `Contents/Helpers/4D1A Tarama.app` içinden `--uygulama` ile başlatır, o oturumun anahtarını stdin'in ilk satırından verir. Onay penceresi ve menü simgesi çıkmaz; program kapanınca köprü de kapanır.
   Çıkış kodları: 2 anahtar yok/kısa, 4 bağlantı noktası dolu (ayrı köprü zaten çalışıyor).
2. **Tek başına**: menü çubuğunda simgesi görünür. Sayfa ilk bağlandığında onay sorar. Chrome ya da Edge gerekir; Safari'nin https sayfadan yerel adrese bağlanmaya izin verdiği doğrulanmadı.

İzinli sayfa adreslerinin tek listesi `Kaynak/Kaynaklar.swift`.

## Windows köprüsünden farkları

- Boş sayfayı cihaz değil köprü ayıklar. Eşik düşüktür: üzerinde baskı ya da tek dolu balon olan sayfa atılmaz.
- Beslemede kâğıt sıkışırsa yarım kalan son sayfa verilmez; önceki sayfalar okunur ve kalan kâğıtların yeniden taranması istenir.
- Cihaz kimlikleri `icc:` ile başlar, `yol` alanı `icc`dir.

## Derleme ve sınama

```
./kopru-mac/derle.sh                         # → kopru-mac/build/4D1A Tarama.app
KOPRU_IMZA="Developer ID Application: …" ./kopru-mac/derle.sh
```

`KOPRU_IMZA` verilmezse yerel (ad-hoc) imza atılır; bu, başka Mac'lere dağıtmaya yetmez.

`./kopru-mac/derle.sh --sinama` sahte tarayıcılı ayrı bir derleme üretir (`build-sinama/`, dağıtılmaz); `.github/workflows/kopru-mac.yml` bunu panelin `kopru.js` dosyasıyla ve güvenlik denetimleriyle dener. Sahte tarayıcı kodu dağıtılan programa girmez.

Geliştirme: `defaults write com.4d1a.tarama-koprusu GelistiriciModu -bool true` ile `http://localhost` sayfaları da kabul edilir.

## Bilinen sınırlar

- **Gerçek tarayıcıyla hiç denenmedi.** Cihaz bulma, besleyici, çift yüz ve sayfa aktarımı gerçek cihazda denenene kadar doğrulanmış sayılmaz.
- Ağ tarayıcısında macOS "yerel ağ" izni sorabilir; reddedilirse cihaz listede çıkmaz (Sistem Ayarları → Gizlilik ve Güvenlik → Yerel Ağ).
- Sürücü bazı cihazlarda deste bitişini hata olarak bildirebilir; ilk gerçek denemede bakılacak.
