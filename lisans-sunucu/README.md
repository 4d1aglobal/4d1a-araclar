# Optik okuma lisans sunucusu

Kurum lisansını bilgisayara bağlayan küçük Cloudflare Worker. Panel (`web/optik-okuma/kurum/`) lisans yüklenince bir kez
`POST /etkinlestir` çağırır, 45 gün geçerli imzalı bir etkinleştirme belgesi alır ve 30 günde bir yeniler. İnternet yokken
belge süresi bitene kadar (en çok 45 gün) çalışır.

**Gizlilik (KVKK):** sunucuya yalnızca lisans dosyası (kurum adı, lisans no, öğrenci/cihaz sınırı, tarihler) ve tarayıcının
ürettiği rastgele cihaz kimliği gider. İsteğe bağlı cihaz adı ("Müdür odası" gibi) kullanıcı yazarsa gider. Öğrenci verisi,
kâğıt görüntüsü ya da IP adresi gitmez, kaydedilmez.

| İstek | Gövde | Yanıt |
|---|---|---|
| `POST /etkinlestir` | `{lisans, cihaz, ad?}` | `{belge, kullanilan, sinir}`; sınır doluysa 409 |
| `POST /birak` | `{lisans, cihaz}` | `{tamam:true}` |
| `GET /durum` | | `{surum, belgeAnahtari}` |

Lisanstaki `cihaz` alanı bilgisayar sınırıdır (yoksa 2). İptal edilen lisanslar `IPTAL` değişkenine yazılır.

## Kurulum (bir kez, terminal gerekmez)

1. Lisans imzalama aracının açık anahtarını `wrangler.toml` (`LISANS_ACIK_ANAHTARLAR`) ve
   `web/optik-okuma/kurum/lisans.js` (`PUBLIC_KEYS`) içine yazın.
2. Cloudflare'de ücretsiz hesap açın. Workers & Pages → **Import a repository** ile bu depoyu seçin; proje adı
   `optik-lisans`, kök klasör `lisans-sunucu`. Cihaz kayıt deposu (KV) ilk dağıtımda kendiliğinden oluşur.
3. `https://optik-lisans.<hesap>.workers.dev/durum` adresini **bir kez** açın. Sunucu belge imza anahtarını o anda üretir,
   özel kısmı kendi deposunda saklar ve açık kısmı `belgeAnahtari` olarak gösterir.
4. Bu adresi `lisans.js` `ACTIVATION_URL` değerine, `belgeAnahtari`'nı `TOKEN_KEYS` listesine yazın. Kurulabilir programda
   aynı adres izin listesine eklenir (`desktop/`).

KV'deki `anahtar` kaydı silinmez: silinirse bütün kurumların etkinleştirmesi yenilenemez. Anahtar elle verilecekse
`node anahtar-uret.mjs` çıktısı `JETON_OZEL_ANAHTAR` gizli değerine girilir; o durumda KV'de anahtar üretilmez.

Bir kurum bilgisayar değiştirip eskisini bırakamadıysa: `npx wrangler kv key get --binding CIHAZLAR "l:<lisans no>"` ile
bakılır, `kv key delete` ile sıfırlanır.

Test: `tests/optik-lisans.spec.ts` sunucu kodunu sahte KV ile doğrudan çalıştırır.
