// Kurum lisansı: 4D1A'nın imzaladığı küçük bir metin dosyası. İmza (Ed25519) bu bilgisayarda, tarayıcının kendi
// şifreleme altyapısıyla (WebCrypto) doğrulanır; lisans hiçbir sunucuya gönderilmez, internet gerekmez.
//
// Dosya biçimi:
//   -----BEGIN 4D1A OPTIK LISANS-----
//   <base64url(JSON)>.<base64url(imza)>
//   -----END 4D1A OPTIK LISANS-----
// JSON: { t:'4d1a-optik-lisans', v:1, no, kurum, ogrenci, paket, baslangic:'YYYY-AA-GG', bitis:'YYYY-AA-GG' }
// İmza, JSON'un UTF-8 baytları üzerinedir.

/**
 * 4D1A lisans imzalama anahtarlarının açık (public) kısımları, ham 32 bayt, base64url.
 * Özel anahtar yalnızca 4D1A'nın bilgisayarında durur (scripts/lisans/imzala.html ile üretilir).
 * Anahtar değiştirilirse eskisi listede bırakılır; eski lisanslar süreleri bitene kadar geçerli kalır.
 */
export const PUBLIC_KEYS = [];

/** Ücretsiz sürümde kayıtlı öğrenci sınırı (18.12.2026 kararı). Sınır yalnızca PUBLIC_KEYS doluyken uygulanır. */
export const FREE_STUDENTS = 50;

const HEAD = '-----BEGIN 4D1A OPTIK LISANS-----', TAIL = '-----END 4D1A OPTIK LISANS-----';
const enc = new TextEncoder(), dec = new TextDecoder();

export function b64u(bytes) {
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function unb64u(s) {
  const t = s.replace(/-/g, '+').replace(/_/g, '/'), p = t + '='.repeat((4 - (t.length % 4)) % 4);
  return Uint8Array.from(atob(p), (c) => c.charCodeAt(0));
}

/** Lisans dosyasının metnini parçalar; biçim bozuksa null. */
export function parseLicense(text) {
  const s = String(text || '').replace(/\r/g, '');
  const a = s.indexOf(HEAD), b = s.indexOf(TAIL);
  const body = (a >= 0 && b > a ? s.slice(a + HEAD.length, b) : s).replace(/\s+/g, '');
  const m = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(body);
  if (!m) return null;
  try {
    const bytes = unb64u(m[1]), data = JSON.parse(dec.decode(bytes));
    if (!data || data.t !== '4d1a-optik-lisans') return null;
    return { data, bytes, sig: unb64u(m[2]), raw: `${HEAD}\n${m[1]}.${m[2]}\n${TAIL}\n` };
  } catch { return null; }
}

/** JSON + imzadan lisans dosyası metni üretir (imzalama aracı ve testler için). */
export function formatLicense(json, sig) {
  return `${HEAD}\n${b64u(enc.encode(json))}.${b64u(sig)}\n${TAIL}\n`;
}

const day = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

/**
 * Lisansı doğrular. Döner: { ok, durum, mesaj, data, kalanGun }
 * durum: 'gecerli' | 'suresi-doldu' | 'baslamadi' | 'imza-gecersiz' | 'bozuk' | 'anahtar-yok' | 'desteklenmiyor'
 */
export async function verifyLicense(text, keys = PUBLIC_KEYS, today = new Date()) {
  const p = parseLicense(text);
  if (!p) return { ok: false, durum: 'bozuk', mesaj: 'Bu dosya 4D1A optik okuma lisansı değil ya da bozulmuş.' };
  const { data } = p;
  if (data.v !== 1) return { ok: false, durum: 'bozuk', mesaj: 'Lisans sürümü bu panelle uyumlu değil. Sayfayı yenileyin.', data };
  if (!keys.length) return { ok: false, durum: 'anahtar-yok', mesaj: 'Lisans doğrulama anahtarı henüz tanımlanmadı.', data };
  if (!globalThis.crypto || !crypto.subtle) return { ok: false, durum: 'desteklenmiyor', mesaj: 'Bu tarayıcı lisans imzasını doğrulayamıyor. Güncel Chrome, Edge, Firefox ya da Safari kullanın.', data };
  let valid = false;
  for (const k of keys) {
    try {
      const key = await crypto.subtle.importKey('raw', unb64u(k), { name: 'Ed25519' }, false, ['verify']);
      if (await crypto.subtle.verify({ name: 'Ed25519' }, key, p.sig, p.bytes)) { valid = true; break; }
    } catch (err) {
      if (err && err.name === 'NotSupportedError') return { ok: false, durum: 'desteklenmiyor', mesaj: 'Bu tarayıcı lisans imzasını doğrulayamıyor. Güncel Chrome, Edge, Firefox ya da Safari kullanın.', data };
    }
  }
  if (!valid) return { ok: false, durum: 'imza-gecersiz', mesaj: 'Lisans imzası doğrulanamadı. Dosya değiştirilmiş ya da 4D1A tarafından verilmemiş.', data };
  const t = day(today);
  if (data.baslangic && t < data.baslangic) return { ok: false, durum: 'baslamadi', mesaj: `Lisans ${trDate(data.baslangic)} tarihinde başlıyor.`, data };
  const kalanGun = Math.round((Date.parse(data.bitis) - Date.parse(t)) / 864e5);
  if (!data.bitis || kalanGun < 0) return { ok: false, durum: 'suresi-doldu', mesaj: `Lisansın süresi ${trDate(data.bitis)} tarihinde doldu.`, data, kalanGun };
  return { ok: true, durum: 'gecerli', mesaj: `${data.kurum} · ${data.ogrenci} öğrenciye kadar · ${trDate(data.bitis)} tarihine kadar geçerli`, data, kalanGun };
}

export function trDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso || '');
}

/* ---------- bilgisayara bağlama (etkinleştirme) ----------
   Lisans ilk yüklemede internetle bir kez etkinleştirilir: sunucuya yalnızca lisans dosyası ve bu tarayıcının ürettiği
   rastgele cihaz kimliği gider (öğrenci verisi asla gitmez). Sunucu, lisanstaki bilgisayar sınırını aşmadan 45 gün geçerli
   imzalı bir belge verir; panel 30 günde bir yeniler, internet yokken belge süresince çalışır. */

/** Lisans sunucusunun adresi. */
export const ACTIVATION_URL = 'https://lisans.4d1a.com';
/** Etkinleştirme belgesini imzalayan sunucu anahtarlarının açık kısımları. Boşken (beta) etkinleştirme istenmez. */
export const TOKEN_KEYS = [];
const DEV_KEY = 'optik-cihaz', TOKEN_KEY = 'optik-lisans-belge', RENEW_DAYS = 30;

const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* özel pencere */ } }, del: (k) => { try { localStorage.removeItem(k); } catch { /* boş */ } } };

/** Bu tarayıcıya özgü rastgele kimlik. Yedek dosyasına girmez; başka bilgisayara taşınmaz. */
export function deviceId() {
  let id = ls.get(DEV_KEY);
  if (!id || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) { id = b64u(crypto.getRandomValues(new Uint8Array(18))); ls.set(DEV_KEY, id); }
  return id;
}
export const storedToken = () => ls.get(TOKEN_KEY);
export const clearToken = () => ls.del(TOKEN_KEY);

/** Etkinleştirme belgesini doğrular: imza, lisans no, bu cihaz ve süre. */
export async function verifyToken(token, licData, keys = TOKEN_KEYS, today = new Date()) {
  const m = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(String(token || ''));
  if (!m) return { ok: false };
  let data; try { data = JSON.parse(dec.decode(unb64u(m[1]))); } catch { return { ok: false }; }
  if (!data || data.t !== '4d1a-optik-etkin') return { ok: false };
  let valid = false;
  for (const k of keys) {
    try {
      const key = await crypto.subtle.importKey('raw', unb64u(k), { name: 'Ed25519' }, false, ['verify']);
      if (await crypto.subtle.verify({ name: 'Ed25519' }, key, unb64u(m[2]), unb64u(m[1]))) { valid = true; break; }
    } catch { /* desteklenmiyor ya da bozuk anahtar */ }
  }
  if (!valid || data.no !== licData.no || data.cihaz !== deviceId() || day(today) > data.gecerli) return { ok: false, data };
  const age = (today - new Date(data.verildi)) / 864e5;
  return { ok: true, data, renew: age >= RENEW_DAYS };
}

async function post(path, body, url) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(url + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal, cache: 'no-store', credentials: 'omit' });
    let j = {}; try { j = await r.json(); } catch { /* boş */ }
    if (!r.ok) { const e = new Error(j.hata || `Lisans sunucusu hata verdi (${r.status}).`); e.status = r.status; throw e; }
    return j;
  } catch (err) {
    if (err.status) throw err;
    const e = new Error('Lisans sunucusuna bağlanılamadı. İnternet bağlantısını kontrol edip tekrar deneyin.'); e.network = true; throw e;
  } finally { clearTimeout(t); }
}

/** Lisansı bu bilgisayarda etkinleştirir (ya da belgeyi yeniler). */
export async function activate(licText, url = ACTIVATION_URL) {
  const j = await post('/etkinlestir', { lisans: licText, cihaz: deviceId() }, url);
  if (!j.belge) throw new Error('Lisans sunucusu belge vermedi.');
  ls.set(TOKEN_KEY, j.belge);
  return j;
}
/** Lisansı bu bilgisayardan bırakır; başka bilgisayarda etkinleştirilebilir. */
export async function release(licText, url = ACTIVATION_URL) {
  await post('/birak', { lisans: licText, cihaz: deviceId() }, url);
  clearToken();
}

/**
 * Lisansın bu bilgisayardaki durumu: imza + süre + (etkinleştirme açıksa) bu cihaz için geçerli belge.
 * Belge yoksa etkinleştirir, eskiyse sessizce yeniler; internet yoksa belge süresince çalışır.
 */
export async function licenseStatus(licText, { keys = PUBLIC_KEYS, tokenKeys = TOKEN_KEYS, url = ACTIVATION_URL, today = new Date() } = {}) {
  const v = await verifyLicense(licText, keys, today);
  if (!v.ok || !tokenKeys.length) return v;
  const tok = storedToken(), t = tok ? await verifyToken(tok, v.data, tokenKeys, today) : null;
  if (t && t.ok) {
    if (t.renew) activate(licText, url).catch(() => { /* çevrimdışı: belge süresince devam */ });
    return { ...v, etkin: true, etkinBitis: t.data.gecerli };
  }
  try {
    await activate(licText, url);
    const t2 = await verifyToken(storedToken(), v.data, tokenKeys, today);
    if (!t2.ok) throw new Error('Etkinleştirme belgesi doğrulanamadı.');
    return { ...v, etkin: true, etkinBitis: t2.data.gecerli };
  } catch (err) {
    const why = t && t.data && t.data.no === v.data.no ? 'Lisansın bu bilgisayardaki etkinleştirmesi sona erdi ve yenilenemedi. ' : 'Lisans bu bilgisayarda etkinleştirilemedi. ';
    return { ok: false, durum: 'etkin-degil', mesaj: why + err.message, data: v.data, network: !!err.network };
  }
}
