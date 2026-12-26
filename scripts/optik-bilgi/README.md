# Optik okuma bilgi bankası

Sayfalar `web/optik-okuma/bilgi/` altındadır ve elle düzenlenmez; kaynak `makaleler/<kisa-ad>.html` dosyalarıdır.

- Yeni yazı: `sablon.html` dosyasını `makaleler/<kisa-ad>.html` olarak kopyalayıp doldurun, sonra `node scripts/optik-bilgi/derle.mjs`.
- `derle.mjs` ortak düzeni (menü, konum satırı, içindekiler, ilgili yazılar, alt bilgi), konu kümelerine göre
  ana sayfayı ve `tests/optik-bilgi.json` listesini üretir; ardından `seo.mjs`'i çağırır (yapısal veri, paylaşım etiketleri,
  `sitemap.xml` içindeki `<!--optik-bilgi-->` satırları, `llms.txt` ve kural denetimi). Yazım kuralları: `KURALLAR.md`.
- Başka bir dalda tam sayfa olarak yazılmış makaleyi kaynağa çevirmek için: `node scripts/optik-bilgi/al.mjs <sayfa.html> <kisa-ad>`.
- Kümeler ve sıra: `kumeler.json`. Yazının `ob-kume` etiketi kümesini belirler; `ob-ilgili` (virgülle kısa adlar) ilgili yazıları öne alır.
- Kurallar: rakip marka adı, okuma doğruluğu iddiası, kaynaksız istatistik ve sınav kurumlarından alınmış metin/görsel yok.
- Program sayfası kapalıyken de bu klasör yayında kalır (`scripts/yayin/optik-kapat.mjs` dokunmaz).
