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
