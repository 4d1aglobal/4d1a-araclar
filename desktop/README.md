# 4D1A Optik Okuma masaüstü programı

`web/optik-okuma` sayfalarını Windows ve macOS programı olarak paketler (Electron). Web kodu tektir; burada kopyası tutulmaz,
`npm run web` paketlemeden önce `desktop/web/` altına alır (reklam ve PWA kodu girmez).

```
npm ci
npm start            # programı kaynaktan aç
npm test             # programı açıp örnek kâğıt okutur; PROGRAM=<exe yolu> ile paketli sürümü dener
npm run paket:win    # dist/4D1A-Optik-Okuma-Kurulum-<sürüm>.exe (önce köprü: iş akışına bakın)
```

## Değişmeyecekler

`app://optik` adresi, `appId`, `productName` ve `package.json` içindeki `name` ilk sürümden sonra değişmez. Öğrenciler, sonuçlar ve
lisans bu adlara bağlı klasörde ve adreste durur; değişirse kullanıcı verilerini göremez.

- Kurulum yeri: `%LOCALAPPDATA%\Programs\4d1a-optik-okuma`
- Veriler: `%APPDATA%\4D1A Optik Okuma` (kaldırınca silinmez)

## Gizlilik

Sayfa yalnızca paketteki dosyalara ve `127.0.0.1:47115` adresindeki tarama köprüsüne erişir;
tek istisna lisans sunucusudur (yalnızca lisans kodu ve rastgele bilgisayar kimliği gider, kod girilmemişse bağlanılmaz). Başka adres açmak gerekirse
`src/protokol.js` içindeki `IZINLI_SUNUCULAR` listesine tam adres yazılır; joker kullanılmaz.

## Tarama köprüsü

Windows'ta `kopru/` programla birlikte gelir. `src/kopru.js` onu `--uygulama` ile başlatır ve oturumluk anahtarı stdin'den verir;
program kapanınca köprü de kapanır.

## Güncelleme ve sürüm

Program ilk açılışta izin alırsa günde bir kez `github.com/4d1aglobal/4d1a-indir` adresine sürüm sorar; öğrenci verisi ya da bilgisayar
kimliği gitmez. İzin yoksa bağlanmaz. Sürüm çıkarma, imza ve gizli değerler: `docs/MASAUSTU-SURUM.md`.
