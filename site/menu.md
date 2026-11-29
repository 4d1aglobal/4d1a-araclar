# "Ücretsiz Araçlar" menüsü (4d1a.com)

Önerilen üst menü etiketi: **Ücretsiz Araçlar** ("Programlar" indirme çağrıştırır; araçlar
tarayıcıda çalıştığı için "Araçlar" daha doğru ve arama niyetine daha yakın).
Daha iddialı alternatifler: "Araç Kutusu", "Bedava Araçlar", "Online Araçlar".

## WordPress.com'da ekleme adımları

1. https://wordpress.com/home/4d1a.com → **Görünüm → Menüler** (blok temada:
   **Görünüm → Düzenleyici → Gezinme**).
2. Üst menüye **Özel Bağlantı** ekle: etiket `Ücretsiz Araçlar`, URL aşağıdaki "Tüm Araçlar".
3. Altına şu alt öğeleri ekle (hepsi Özel Bağlantı):

| Etiket | Bağlantı (şimdilik) | DNS sonrası |
|---|---|---|
| Tüm Araçlar | https://araclar.4d1a.com/ | https://araclar.4d1a.com/ |
| Resimden PDF'e | …/ucretsiz-araclar/resimden-pdfe/ | …/resimden-pdfe/ |
| PDF Birleştir | …/ucretsiz-araclar/pdf-birlestir/ | …/pdf-birlestir/ |
| PDF Böl | …/ucretsiz-araclar/pdf-bol/ | …/pdf-bol/ |
| PDF'den Resme | …/ucretsiz-araclar/pdfden-resme/ | …/pdfden-resme/ |
| Neden Ücretsiz? | /ucretsiz-programlar (WordPress sayfası) | aynı |

4. **Sayfalar → Yeni Sayfa**: başlık "Ücretsiz Araçlar", kalıcı bağlantı `/ucretsiz-programlar`,
   içerik `site/ucretsiz-programlar.md` dosyasından.

## Alt alan adı (araclar.4d1a.com) için DNS

Alan adı WordPress.com'da yönetiliyorsa: **Yükseltmeler → Alan Adları → 4d1a.com →
DNS kayıtları** → yeni kayıt:

- Tür: `CNAME` · Ad: `araclar` · Değer: `4d1aglobal.github.io` · TTL: varsayılan

Kayıt eklendikten sonra `docs/CNAME.bekliyor` dosyası `web/CNAME` olarak geri taşınır ve
GitHub → Settings → Pages → Custom domain alanına `araclar.4d1a.com` yazılır
(bunu ben yaparım; DNS kaydını eklediğinizi söylemeniz yeter).
