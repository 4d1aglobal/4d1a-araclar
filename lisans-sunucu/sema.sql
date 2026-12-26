-- D1 veritabanı: optik-lisans. Kişisel veri yok: yalnız kurum adı, sınırlar, tarihler ve rastgele cihaz kimliği.
CREATE TABLE IF NOT EXISTS lisans (
  kod TEXT PRIMARY KEY, no TEXT NOT NULL UNIQUE, kurum TEXT NOT NULL, ogrenci INTEGER NOT NULL, cihaz INTEGER NOT NULL,
  baslangic TEXT NOT NULL, bitis TEXT NOT NULL, iptal INTEGER NOT NULL DEFAULT 0, notu TEXT NOT NULL DEFAULT '', olusturma TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cihaz (
  kod TEXT NOT NULL, id TEXT NOT NULL, ilk TEXT NOT NULL, son TEXT NOT NULL, PRIMARY KEY (kod, id)
);
-- anahtar: belge imza anahtarı {ozel, acik} | yonetici: {tuz, ozet} | oturum: çerez imza değeri | kurulum: {ozet, son}
CREATE TABLE IF NOT EXISTS ayar (ad TEXT PRIMARY KEY, deger TEXT NOT NULL);
