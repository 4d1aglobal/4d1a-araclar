// Kurum verisinin bilgisayarda (tarayıcının IndexedDB deposunda) saklanması. Hiçbir veri ağa gitmez.
// Depolar: ayar (kurum bilgisi), ogrenci, sinav, sonuc, form (yayınevi formu şablonları). Yedek tek bir JSON dosyasıdır.
const DB_NAME = 'optik-kurum', DB_VER = 2;
const STORES = ['ayar', 'ogrenci', 'sinav', 'sonuc', 'form'];
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('ayar')) db.createObjectStore('ayar', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('ogrenci')) {
        const s = db.createObjectStore('ogrenci', { keyPath: 'id', autoIncrement: true });
        s.createIndex('no', 'no', { unique: true });
      }
      if (!db.objectStoreNames.contains('sinav')) db.createObjectStore('sinav', { keyPath: 'id', autoIncrement: true });
      if (!db.objectStoreNames.contains('sonuc')) {
        const s = db.createObjectStore('sonuc', { keyPath: 'id', autoIncrement: true });
        s.createIndex('sinav', 'sinavId');
      }
      if (!db.objectStoreNames.contains('form')) db.createObjectStore('form', { keyPath: 'id', autoIncrement: true });
    };
    // başka sekmede yeni sürüm açılırsa bağlantı bırakılır; açma hatasında sonraki deneme yeniden açar
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbp = null; }; resolve(r.result); };
    r.onerror = () => { dbp = null; reject(r.error); };
  });
  return dbp;
}
const done = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
/**
 * Her yazmadan sonra çağrılır. Otomatik yedek 'kp-db-yazildi' olayını dinler (otoyedek.js); açık öteki sekmeler
 * 'kp-baska-sekme' olayını alıp listelerini yeniler (panel.js). ne: 'silindi' bütün veri silindi, 'yuklendi' yedek geri yüklendi.
 */
const yazildi = (ne) => {
  if (kanal) kanal.postMessage(ne || 'yazildi');
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('kp-db-yazildi', { detail: ne }));
};
async function tx(store, mode, fn) {
  const db = await open(), t = db.transaction(store, mode), out = fn(t.objectStore(store));
  const val = out instanceof IDBRequest ? await done(out) : await out;
  await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
  if (mode === 'readwrite') yazildi();
  return val;
}

export const all = (store) => tx(store, 'readonly', (s) => s.getAll());
export const get = (store, id) => tx(store, 'readonly', (s) => s.get(id));
export const put = async (store, v) => { const id = await tx(store, 'readwrite', (s) => s.put(v)); if (store === 'sonuc') ozetYaz(id, v); return id; };
export const del = async (store, id) => { const r = await tx(store, 'readwrite', (s) => s.delete(id)); if (store === 'sonuc') ozetYaz(id, null); return r; };
export const byExam = (sinavId) => tx('sonuc', 'readonly', (s) => s.index('sinav').getAll(sinavId));

/* Sınavın sonuçlarının görüntüsüz özeti. Yığın okunurken her kâğıtta bütün sonuçları (görüntüleriyle) depodan yeniden okumak
   süreyi kâğıt sayısının karesiyle büyütür; özet bellekte tutulur ve her yazmada güncellenir. Başka sekme yazarsa atılır. */
let ozet = null, ozetSurum = 0;
const kanal = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('optik-kurum-sonuc');
const ozetAt = () => { ozet = null; ozetSurum++; };
if (kanal) kanal.onmessage = (e) => { ozetAt(); if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('kp-baska-sekme', { detail: e.data })); };
const hafif = (v, id) => { const { gorsel, gorselGeo, ...r } = v; return { ...r, id }; };
function ozetYaz(id, v) {
  ozetSurum++;
  if (!ozet) return;
  if (v && v.sinavId === ozet.sinavId) ozet.kayit.set(id, hafif(v, id)); else ozet.kayit.delete(id);
}
/** byExam ile aynı kayıtlar, kâğıt görüntüsü olmadan. Değiştirip yazmak için kaydın tamamını get ile alın. */
export async function byExamLight(sinavId) {
  if (!ozet || ozet.sinavId !== sinavId) {
    const surum = ozetSurum, kayit = new Map((await byExam(sinavId)).map((r) => [r.id, hafif(r, r.id)]));
    if (surum !== ozetSurum || !kanal) return [...kayit.values()]; // okurken başka yazma oldu: saklanmaz
    ozet = { sinavId, kayit };
  }
  return [...ozet.kayit.values()];
}
/** Sonuçların kâğıt görüntüsünü siler. Kayıt işlem içinde yeniden okunur: bu arada silinen ya da değişen sonuç eski hâline dönmez. */
export async function dropImages(ids) {
  await tx('sonuc', 'readwrite', (s) => Promise.all(ids.map((id) => done(s.get(id)).then((r) => { if (!r) return null; const { gorsel, gorselGeo, ...rest } = r; return done(s.put(rest)); }))));
  ozetAt();
}

/** Birden çok kaydı tek işlemde yazar. Döner: yazılan anahtarlar. */
export async function putMany(store, list) {
  const ids = await tx(store, 'readwrite', (s) => Promise.all(list.map((v) => done(s.put(v)))));
  if (store === 'sonuc') ozetAt();
  return ids;
}
/** Sınavı ve ona ait bütün sonuçları siler. */
export async function deleteExam(id) {
  const rs = await byExam(id);
  await tx('sonuc', 'readwrite', (s) => Promise.all(rs.map((r) => done(s.delete(r.id)))));
  ozetAt();
  await del('sinav', id);
}

/** Bütün veriyi yedek nesnesine çevirir. */
export async function backup() {
  const out = { tur: '4d1a-optik-kurum-yedek', surum: 1, tarih: new Date().toISOString() };
  // kâğıt görüntüleri yedeğe girmez (boyut ve kişisel veri): yalnızca okunan cevaplar yedeklenir
  for (const s of STORES) out[s] = (await all(s)).map((v) => { if (s !== 'sonuc' || !(v.gorsel || v.gorselGeo)) return v; const { gorsel, gorselGeo, ...rest } = v; return rest; });
  return out;
}
/* ---------- parolalı yedek (WebCrypto: PBKDF2-SHA256 310.000 tur → AES-GCM 256) ---------- */
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
async function keyOf(pw, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
/** Paroladan yeni bir yedek anahtarı türetir (anahtar dışarı aktarılamaz). */
export async function backupKey(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16)); return { key: await keyOf(pw, salt), salt };
}
export async function encryptBackup(data, pw) { const { key, salt } = await backupKey(pw); return encryptWithKey(data, key, salt); }
export async function encryptWithKey(data, key, salt) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(data))));
  return { tur: '4d1a-optik-kurum-yedek-sifreli', surum: 1, tarih: data.tarih, kdf: 'PBKDF2-SHA256-310000', salt: b64(salt), iv: b64(iv), veri: b64(ct) };
}
/** Aynı tuzla türetilmiş anahtarla açar; tuz farklıysa null döner. */
export async function decryptWithKey(enc, key, salt) {
  if (enc.salt !== b64(salt)) return null;
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(enc.iv) }, key, unb64(enc.veri))));
}
export async function decryptBackup(enc, pw) {
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(enc.iv) }, await keyOf(pw, unb64(enc.salt)), unb64(enc.veri));
    return JSON.parse(new TextDecoder().decode(pt));
  } catch { throw new Error('Parola yanlış ya da yedek dosyası bozuk.'); }
}

/** Yedek dosyasını denetler: bozuk kayıt, onay istenmeden ve mevcut veri silinmeden önce ortaya çıksın. Sorun varsa hata fırlatır. */
export function checkBackup(data) {
  if (!data || data.tur !== '4d1a-optik-kurum-yedek') throw new Error('Bu dosya bir optik okuma kurum yedeği değil.');
  const kimlik = (v, s) => (v.id === undefined ? s !== 'ayar' : typeof v.id === 'string' || Number.isFinite(v.id)); // yalnızca 'ayar' kaydı kendi kimliğini getirmek zorunda
  for (const s of STORES) {
    if (data[s] != null && !Array.isArray(data[s])) throw new Error('Yedek dosyası bozuk; mevcut veriler değiştirilmedi.');
    if ((data[s] || []).some((v) => !v || typeof v !== 'object' || Array.isArray(v) || !kimlik(v, s))) throw new Error('Yedek dosyasında bozuk kayıt var; mevcut veriler değiştirilmedi.');
  }
}

/**
 * Yedekten geri yükler; mevcut verinin tamamı silinir. Kâğıt görüntüleri yedekte yoktur: aynı kimlik, sınav ve
 * numarayla geri dönen sonuçların görüntüleri korunur, diğerlerininki silinir.
 */
export async function restore(data) {
  checkBackup(data);
  const eski = new Map((await all('sonuc')).filter((v) => v.gorsel).map((v) => [v.id, v]));
  const db = await open(), t = db.transaction(STORES, 'readwrite');
  try {
    for (const s of STORES) {
      const st = t.objectStore(s); st.clear();
      for (const v of data[s] || []) {
        const e = s === 'sonuc' ? eski.get(v.id) : null;
        st.put(e && e.no === v.no && e.sinavId === v.sinavId ? { ...v, gorsel: e.gorsel, gorselGeo: e.gorselGeo } : v);
      }
    }
  } catch (err) { console.error(err); t.abort(); throw new Error('Yedek dosyasında bozuk kayıt var; mevcut veriler değiştirilmedi.'); }
  await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('Yedek yüklenemedi; dosyadaki kayıtlar çakışıyor olabilir.')); });
  ozetAt();
  yazildi('yuklendi');
}
/** Bütün kurum verisini siler. */
export async function wipe() {
  const db = await open(), t = db.transaction(STORES, 'readwrite');
  for (const s of STORES) t.objectStore(s).clear();
  await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); });
  ozetAt();
  yazildi('silindi');
}
