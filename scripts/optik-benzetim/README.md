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
