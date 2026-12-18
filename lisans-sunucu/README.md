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
| `GET /durum` | | `{surum}` |

Lisanstaki `cihaz` alanı bilgisayar sınırıdır (yoksa 2). İptal edilen lisanslar `IPTAL` değişkenine yazılır.

## Kurulum (bir kez)

1. Cloudflare hesabı açın; `4d1a.com` alan adı Cloudflare'de değilse `lisans.4d1a.com` için CNAME/özel alan adı ayarlayın.
2. `cd lisans-sunucu && npx wrangler login`
3. `npx wrangler kv namespace create CIHAZLAR` → çıkan id'yi `wrangler.toml`'a yazın.
4. Etkinleştirme belgesi anahtarı: `node anahtar-uret.mjs` → özel anahtarı `npx wrangler secret put JETON_OZEL_ANAHTAR` ile girin,
   açık anahtarı `web/optik-okuma/kurum/lisans.js` içindeki `TOKEN_KEYS` listesine ekleyin.
5. Lisans imzalama aracının açık anahtarını hem `wrangler.toml` (`LISANS_ACIK_ANAHTARLAR`) hem `lisans.js` (`PUBLIC_KEYS`) içine yazın.
6. `npx wrangler deploy`

Bir kurum bilgisayar değiştirip eskisini bırakamadıysa: `npx wrangler kv key get --binding CIHAZLAR "l:<lisans no>"` ile
bakılır, `kv key delete` ile sıfırlanır.

Test: `tests/optik-lisans.spec.ts` sunucu kodunu sahte KV ile doğrudan çalıştırır.
