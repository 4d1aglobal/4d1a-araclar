// 4D1A Optik Okuma lisans sunucusu (Cloudflare Worker).
// Görevi yalnızca lisansı bilgisayara bağlamak: imzalı lisans dosyasını doğrular, lisanstaki bilgisayar sayısını aşmadan
// rastgele cihaz kimliğini kaydeder ve panele 45 gün geçerli, imzalı bir etkinleştirme belgesi verir.
// Sunucuya öğrenci verisi, kâğıt, ad ya da IP adresi gelmez/kaydedilmez: yalnızca lisans no ve rastgele cihaz kimliği.
//
// Ortam (wrangler.toml / gizli değerler):
//   CIHAZLAR               KV ad alanı: "l:<lisans no>" → {"cihazlar":[{"id","ad","ilk","son"}]}
//   LISANS_ACIK_ANAHTARLAR lisans imza anahtarlarının açık kısımları (virgülle, base64url ham 32 bayt)
//   JETON_OZEL_ANAHTAR     (isteğe bağlı) belge imza anahtarı (pkcs8, base64url) — gizli değer. Verilmezse sunucu anahtarını
//                          ilk GET /durum isteğinde kendisi üretip KV'de "anahtar" kaydında saklar; özel kısım hiç dışarı çıkmaz
//   IPTAL                  iptal edilen lisans numaraları (virgülle)
//   IZINLI_KAYNAKLAR       CORS kaynakları (virgülle), varsayılan https://araclar.4d1a.com
//
//   POST /etkinlestir {lisans, cihaz, ad?} → {belge}   (aynı cihaz tekrar gelirse yenilenir)
//   POST /birak       {lisans, cihaz}      → {tamam:true}
//   GET  /durum                            → {surum, belgeAnahtari}   (açık anahtar: lisans.js TOKEN_KEYS)

export const SURUM = '1.1.0';
const ANAHTAR_KAYDI = 'anahtar';   // lisans kayıtları "l:" ile başladığı için çakışmaz
const GECERLILIK_GUN = 45;          // çevrimdışı çalışma süresi; panel 30 günde bir yeniler
const VARSAYILAN_CIHAZ = 2;
const HEAD = '-----BEGIN 4D1A OPTIK LISANS-----', TAIL = '-----END 4D1A OPTIK LISANS-----';
const enc = new TextEncoder(), dec = new TextDecoder();

export const b64u = (bytes) => { let s = ''; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const unb64u = (s) => { const t = s.replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(t + '='.repeat((4 - (t.length % 4)) % 4)), (c) => c.charCodeAt(0)); };
const liste = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
const gun = (d) => d.toISOString().slice(0, 10);

function lisansCoz(text) {
  const s = String(text || '').replace(/\r/g, ''), a = s.indexOf(HEAD), b = s.indexOf(TAIL);
  const body = (a >= 0 && b > a ? s.slice(a + HEAD.length, b) : s).replace(/\s+/g, '');
  const m = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(body);
  if (!m || body.length > 4096) return null;
  try {
    const bytes = unb64u(m[1]), data = JSON.parse(dec.decode(bytes));
    return data && data.t === '4d1a-optik-lisans' && data.v === 1 ? { data, bytes, sig: unb64u(m[2]) } : null;
  } catch { return null; }
}

async function lisansDogrula(text, env, now) {
  const p = lisansCoz(text);
  if (!p) return { hata: 'Lisans dosyası okunamadı.', kod: 400 };
  let ok = false;
  for (const k of liste(env.LISANS_ACIK_ANAHTARLAR)) {
    try {
      const key = await crypto.subtle.importKey('raw', unb64u(k), { name: 'Ed25519' }, false, ['verify']);
      if (await crypto.subtle.verify({ name: 'Ed25519' }, key, p.sig, p.bytes)) { ok = true; break; }
    } catch { /* geçersiz anahtar biçimi: sonrakine bak */ }
  }
  if (!ok) return { hata: 'Lisans imzası doğrulanamadı.', kod: 403 };
  const d = p.data, t = gun(now);
  if (liste(env.IPTAL).includes(String(d.no))) return { hata: 'Bu lisans iptal edilmiş. 4D1A ile iletişime geçin.', kod: 403 };
  if (d.baslangic && t < d.baslangic) return { hata: 'Lisans henüz başlamadı.', kod: 403 };
  if (!d.bitis || t > d.bitis) return { hata: 'Lisansın süresi dolmuş.', kod: 403 };
  return { data: d };
}

// Belge imza anahtarı yalnızca kurulumda, /durum ilk açıldığında üretilir: etkinleştirme isteği sırasında üretilseydi
// KV gecikmesi yüzünden iki farklı anahtar oluşabilirdi.
async function belgeAnahtari(env, uret = false) {
  if (env.JETON_OZEL_ANAHTAR) return { ozel: env.JETON_OZEL_ANAHTAR, acik: '' };
  const kayit = await env.CIHAZLAR.get(ANAHTAR_KAYDI, 'json');
  if (kayit || !uret) return kayit;
  const cift = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const yeni = { ozel: b64u(await crypto.subtle.exportKey('pkcs8', cift.privateKey)), acik: b64u(await crypto.subtle.exportKey('raw', cift.publicKey)) };
  await env.CIHAZLAR.put(ANAHTAR_KAYDI, JSON.stringify(yeni));
  return yeni;
}

async function belgeImzala(obj, ozel) {
  const key = await crypto.subtle.importKey('pkcs8', unb64u(ozel), { name: 'Ed25519' }, false, ['sign']);
  const json = enc.encode(JSON.stringify(obj));
  return `${b64u(json)}.${b64u(await crypto.subtle.sign({ name: 'Ed25519' }, key, json))}`;
}

function cors(req, env) {
  const origin = req.headers.get('Origin') || '', izinli = liste(env.IZINLI_KAYNAKLAR || 'https://araclar.4d1a.com');
  const h = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' };
  if (izinli.includes(origin)) Object.assign(h, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' });
  return h;
}

export default {
  async fetch(req, env, ctx, now = new Date()) {
    const h = cors(req, env), url = new URL(req.url);
    const yanit = (kod, body) => new Response(JSON.stringify(body), { status: kod, headers: h });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    if (req.method === 'GET' && url.pathname === '/durum') return yanit(200, { surum: SURUM, belgeAnahtari: (await belgeAnahtari(env, true)).acik });
    if (req.method !== 'POST' || !['/etkinlestir', '/birak'].includes(url.pathname)) return yanit(404, { hata: 'Bilinmeyen istek.' });

    let g;
    try { const text = await req.text(); if (text.length > 8192) throw new Error(); g = JSON.parse(text); } catch { return yanit(400, { hata: 'İstek okunamadı.' }); }
    const cihaz = String(g.cihaz || '');
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(cihaz)) return yanit(400, { hata: 'Cihaz kimliği geçersiz.' });
    const v = await lisansDogrula(g.lisans, env, now);
    if (v.hata) return yanit(v.kod, { hata: v.hata });
    const d = v.data, anahtar = `l:${d.no}`;
    const kayit = (await env.CIHAZLAR.get(anahtar, 'json')) || { cihazlar: [] };
    const i = kayit.cihazlar.findIndex((c) => c.id === cihaz);

    if (url.pathname === '/birak') {
      if (i >= 0) { kayit.cihazlar.splice(i, 1); await env.CIHAZLAR.put(anahtar, JSON.stringify(kayit)); }
      return yanit(200, { tamam: true });
    }

    const imza = await belgeAnahtari(env);
    if (!imza) return yanit(503, { hata: 'Lisans sunucusunun kurulumu tamamlanmamış. 4D1A ile iletişime geçin.' });
    const sinir = Math.max(1, Number(d.cihaz) || VARSAYILAN_CIHAZ);
    const ad = String(g.ad || '').slice(0, 60);
    if (i >= 0) { kayit.cihazlar[i].son = gun(now); if (ad) kayit.cihazlar[i].ad = ad; }
    else {
      if (kayit.cihazlar.length >= sinir) {
        return yanit(409, { hata: `Bu lisans ${sinir} bilgisayarda etkin. Kullanmadığınız bir bilgisayarda panelden "Bu bilgisayarda lisansı bırak"ı seçin ya da 4D1A ile iletişime geçin.`, sinir });
      }
      kayit.cihazlar.push({ id: cihaz, ad, ilk: gun(now), son: gun(now) });
    }
    await env.CIHAZLAR.put(anahtar, JSON.stringify(kayit));
    const son = new Date(now.getTime() + GECERLILIK_GUN * 864e5);
    const belge = await belgeImzala({ t: '4d1a-optik-etkin', v: 1, no: d.no, cihaz, verildi: now.toISOString(), gecerli: gun(son < new Date(d.bitis) ? son : new Date(d.bitis)) }, imza.ozel);
    return yanit(200, { belge, kullanilan: kayit.cihazlar.length, sinir });
  },
};
