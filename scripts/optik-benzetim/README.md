# Kurşun kalem ve tarayıcı benzetimi

Doğruluk kitinin formlarını bilgisayarda kurşun kalemle doldurulmuş ve taranmış gibi bozar, programa okutur ve
bilinen cevaplarla karşılaştırır. **Benzetimdir; gerçek kalem ve tarayıcı testi yerine geçmez, sitede doğruluk
iddiası olarak kullanılmaz.** Okuma motoruna dokunan her değişiklikte önce/sonra karşılaştırması için kullanın.

Gerekenler: Node + Playwright, Python 3 (numpy, Pillow), `pdftoppm`. `web/` klasörü 3100 portunda yayınlanmalı.

```
node formlar.cjs form KRS4:40:8 KRS9:90:8 KRT2:120:4   # kit kodu : soru : kâğıt
python3 doldur.py form tarama KRS4 KRS9 KRT2            # önceden belirlenmiş 20 kalem × tarayıcı koşulu
node oku.cjs rapor.json tarama/*.jpg
python3 ozet.py rapor.json tarama -v -e
```

`doldur.py … --rastgele 7` koşulları rastgele seçer. Eşik ayarlarken bir tohumla çalışıp sonucu başka bir tohum ve
başka kit kodlarıyla sınayın. Üretilen kâğıtlar depoya konmaz.

## Bütün form türleri (tarayıcısız, hızlı)

Kendi formumuz, yayınevi formu, izli form ve yoklama formu uydurma düzenlerle birlikte ölçülür:

```
node formlar-hepsi.mjs plan /tmp/b 20 1        # klasör, tür başına kâğıt, tohum
python3 hepsi.py /tmp/b 1                      # kâğıtları doldurur ve "tarar"
node formlar-hepsi.mjs oku /tmp/b              # özet; -e ile sessiz hatalar tek tek
node formlar-hepsi.mjs oku /tmp/b -n           # hata ve kontrollerin nedene (işaret türü, gerekçe) göre dökümü
OPTIK=/tmp/eski/web/optik-okuma/ node formlar-hepsi.mjs oku /tmp/b   # aynı kâğıtları başka sürüme okutur
```

Sütunlar: `red` okunamayan kâğıt, `boş→kontrol` boş olup kontrole düşen soru, `sessiz hata` uyarısız yanlış okunan soru.
Boşların bir bölümüne bilerek kalem noktası konur; bunların kontrole düşmesi beklenir. Siyah beyaz (1 bit) taramada
kaybolan açık işaret yazılımla geri getirilemez, bu koşuldaki sessiz hatalar gri ton uyarısıyla karşılanır.
