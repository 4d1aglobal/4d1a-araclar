# 4D1A Ücretsiz Araçlar

[4d1a.com](https://4d1a.com) tarafından sunulan, tamamen ücretsiz online araçlar
ve bunların Windows/macOS sürümleri. **Dosyalar sunucuya yüklenmez** — her şey tarayıcıda çalışır.
Kayıt yok, limit yok, izleme yok.

Canlı: https://araclar.4d1a.com (yayın sonrası)

| Araç | Durum |
|---|---|
| Resimden PDF'e | geliştiriliyor |
| PDF Birleştir | geliştiriliyor |
| PDF Böl / Sayfa Çıkar | geliştiriliyor |
| PDF'den Resme | geliştiriliyor |
| PDF Küçült, PDF'den Word'e, Word'den PDF'e, Resim Küçült, Zip | planlandı (Faz 2) |
| QR Kod, Şifre Üretici, Metin Araçları | planlandı (Faz 3) |

Tam liste ve yol haritası: [docs/PLAN.md](docs/PLAN.md).

## Geliştirme

Gereksinim: Node 20+ (yalnızca yerel sunucu ve testler için; site bundler kullanmaz).

```
npm install
npx serve web
npx playwright test
```

Proje kuralları: [CLAUDE.md](CLAUDE.md). Katkı için önce bir issue açın.

## Lisans

Tüm hakları saklıdır © 2026 4D1A GLOBAL TEKNOLOJİ SANAYİ VE TİCARET LİMİTED ŞİRKETİ ([LICENSE](LICENSE)).
Kod GitHub'da yalnızca incelenmek için görüntülenebilir; yazılı izin olmadan kopyalanamaz,
değiştirilemez, dağıtılamaz ve başka bir yerde yayınlanamaz. "4D1A" adı ve logosu markamızdır.
Üçüncü parti bileşenler kendi lisanslarına tabidir: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
