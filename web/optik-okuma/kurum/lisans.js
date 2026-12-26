// Kurum lisansı: 4D1A'nın verdiği kod (4D1A-XXXX-XXXX-XXXX-XXXX) bir kez internetle açılır. Lisans sunucusuna yalnızca
// kod ve bu tarayıcının ürettiği rastgele bilgisayar kimliği gider; öğrenci verisi ve kâğıtlar hiçbir zaman gitmez.
// Sunucu, bilgisayar sınırını aşmadan bu bilgisayara özel imzalı bir belge verir (en çok 45 gün geçerli). Belge burada
// WebCrypto ile doğrulanır, internet varken haftada bir yenilenir, internet yokken süresince çalışır.
//
// Belge: <base64url(JSON)>.<base64url(Ed25519 imza)>
// JSON: { t:'4d1a-optik-lisans', v:2, no, kurum, ogrenci, bitis, cihaz, verildi, gecerli }

/** Lisans sunucusunun belge imza anahtarının açık kısmı. Boşken deneme sınırı ve lisans uygulanmaz. */
export const PUBLIC_KEYS = ['oves8f8DvfXvOVQ6YVrwqghzQryNHfLr3MKRnHGC4_Q'];
/** Lisans sunucusunun adresi (`lisans-sunucu/`). */
export const LICENSE_URL = 'https://optik-lisans.4d1a.workers.dev';
const CODE_KEY = 'optik-lisans', TOKEN_KEY = 'optik-lisans-belge', DEV_KEY = 'optik-cihaz', RENEW_DAYS = 7;

const enc = new TextEncoder(), dec = new TextDecoder();
export function b64u(bytes) {
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function unb64u(s) {
  const t = s.replace(/-/g, '+').replace(/_/g, '/'), p = t + '='.repeat((4 - (t.length % 4)) % 4);
  return Uint8Array.from(atob(p), (c) => c.charCodeAt(0));
}
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const del = (k) => { try { localStorage.removeItem(k); } catch { /* depolama kapalı */ } };
function put(k, v) { try { localStorage.setItem(k, v); } catch { throw new Error('Lisans kaydedilemedi: tarayıcı depolaması kapalı ya da dolu. Gizli pencerede olabilirsiniz.'); } }

const day = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
export function trDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso || '');
}

/** Bu tarayıcıya özgü rastgele kimlik. Yedek dosyasına girmez; başka bilgisayara taşınmaz. */
export function deviceId() {
  let id = get(DEV_KEY);
  if (!id || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) { id = b64u(crypto.getRandomValues(new Uint8Array(18))); put(DEV_KEY, id); }
  return id;
}
/** Kayıtlı lisans kodu; yoksa null. Yedeğe girmez: her bilgisayarda ayrıca yazılır. */
export const storedCode = () => get(CODE_KEY);
export const CODE_STORAGE_KEY = CODE_KEY;

/**
 * Bu bilgisayardaki belgeyi doğrular. Döner: { ok, durum, mesaj, data, kalanGun, renew }
 * durum: 'gecerli' | 'suresi-doldu' | 'yenilenmeli' | 'desteklenmiyor' | 'gecersiz'
 */
export async function verifyToken(token, keys = PUBLIC_KEYS, today = new Date()) {
  const bad = { ok: false, durum: 'gecersiz', mesaj: 'Lisans bu bilgisayarda doğrulanamadı.' };
  const old = { ok: false, durum: 'desteklenmiyor', mesaj: 'Bu tarayıcı lisansı doğrulayamıyor. Güncel Chrome, Edge, Firefox ya da Safari kullanın.' };
  const m = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(String(token || ''));
  if (!m) return bad;
  if (!globalThis.crypto || !crypto.subtle) return old;
  let data, valid = false;
  try { data = JSON.parse(dec.decode(unb64u(m[1]))); } catch { return bad; }
  for (const k of keys) {
    try {
      const key = await crypto.subtle.importKey('raw', unb64u(k), { name: 'Ed25519' }, false, ['verify']);
      if (await crypto.subtle.verify({ name: 'Ed25519' }, key, unb64u(m[2]), unb64u(m[1]))) { valid = true; break; }
    } catch (err) { if (err && err.name === 'NotSupportedError') return old; }
  }
  if (!valid || !data || data.t !== '4d1a-optik-lisans' || data.v !== 2 || data.cihaz !== deviceId()) return bad;
  const t = day(today), kalanGun = Math.round((Date.parse(data.bitis) - Date.parse(t)) / 864e5);
  if (kalanGun < 0) return { ok: false, durum: 'suresi-doldu', mesaj: `Lisansın süresi ${trDate(data.bitis)} tarihinde doldu.`, data, kalanGun };
  if (t > data.gecerli) return { ok: false, durum: 'yenilenmeli', mesaj: 'Lisansın bu bilgisayarda yenilenmesi gerekiyor. İnternete bağlanıp sayfayı yenileyin.', data, kalanGun };
  return { ok: true, durum: 'gecerli', mesaj: `${data.kurum} · ${data.ogrenci} öğrenciye kadar · ${trDate(data.bitis)} tarihine kadar geçerli`, data, kalanGun, renew: (today - new Date(data.verildi)) / 864e5 >= RENEW_DAYS };
}

async function post(path, body) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(LICENSE_URL + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal, cache: 'no-store', credentials: 'omit' });
    let j = {}; try { j = await r.json(); } catch { /* gövdesiz yanıt */ }
    if (!r.ok) { const e = new Error(j.hata || `Lisans sunucusu hata verdi (${r.status}).`); e.status = r.status; throw e; }
    return j;
  } catch (err) {
    if (err.status) throw err;
    throw new Error('Lisans sunucusuna bağlanılamadı. İnternet bağlantısını kontrol edip tekrar deneyin.');
  } finally { clearTimeout(t); }
}

/** Kodu bu bilgisayarda açar. Kod geçersizse hata verir ve yüklü lisansa dokunmaz. */
export async function activate(code) {
  const { belge } = await post('/etkinlestir', { kod: code, cihaz: deviceId() });
  const v = await verifyToken(belge);
  if (v.durum === 'gecersiz' || v.durum === 'desteklenmiyor') throw new Error(v.mesaj);
  put(CODE_KEY, code); put(TOKEN_KEY, belge);
  return v;
}
/** Lisansı bu bilgisayardan bırakır; başka bilgisayarda açılabilir. İnternet yoksa hata verir, lisans yerinde kalır. */
export async function release() {
  try { await post('/birak', { kod: storedCode(), cihaz: deviceId() }); } catch (err) { if (err.status !== 404 && err.status !== 400) throw err; }
  del(CODE_KEY); del(TOKEN_KEY);
}

/** Bu bilgisayarın lisans durumu; kod yoksa null. Geçerliyse hemen döner ve gerekirse arka planda yeniler. */
export async function licenseStatus(onRenew) {
  const code = storedCode(); if (!code) return null;
  const v = await verifyToken(get(TOKEN_KEY));
  if (v.ok) {
    // iptal edilen lisans yenilemede kapanır; internet yoksa belge süresince devam eder
    if (v.renew) activate(code).then(onRenew, (err) => { if (err.status === 403) { del(TOKEN_KEY); onRenew({ ok: false, durum: 'gecersiz', mesaj: err.message, data: v.data }); } });
    return v;
  }
  // süresi dolmuş ya da eksik belge: lisans sunucuda uzatılmış olabilir
  try { return await activate(code); } catch (err) { return { ...v, ok: false, mesaj: err.status || v.durum === 'gecersiz' ? err.message : v.mesaj }; }
}
