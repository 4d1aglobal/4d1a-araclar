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
async function tx(store, mode, fn) {
  const db = await open(), t = db.transaction(store, mode), out = fn(t.objectStore(store));
  const val = out instanceof IDBRequest ? await done(out) : await out;
  await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
  return val;
}

export const all = (store) => tx(store, 'readonly', (s) => s.getAll());
export const get = (store, id) => tx(store, 'readonly', (s) => s.get(id));
export const put = (store, v) => tx(store, 'readwrite', (s) => s.put(v));
export const del = (store, id) => tx(store, 'readwrite', (s) => s.delete(id));
export const byExam = (sinavId) => tx('sonuc', 'readonly', (s) => s.index('sinav').getAll(sinavId));

/** Birden çok kaydı tek işlemde yazar. Döner: yazılan anahtarlar. */
export function putMany(store, list) {
  return tx(store, 'readwrite', (s) => Promise.all(list.map((v) => done(s.put(v)))));
}
/** Sınavı ve ona ait bütün sonuçları siler. */
export async function deleteExam(id) {
  const rs = await byExam(id);
  await tx('sonuc', 'readwrite', (s) => Promise.all(rs.map((r) => done(s.delete(r.id)))));
  await del('sinav', id);
}

/** Bütün veriyi yedek nesnesine çevirir. */
export async function backup() {
  const out = { tur: '4d1a-optik-kurum-yedek', surum: 1, tarih: new Date().toISOString() };
  // kâğıt görüntüleri yedeğe girmez (boyut ve kişisel veri): yalnızca okunan cevaplar yedeklenir
  for (const s of STORES) out[s] = (await all(s)).map((v) => { if (s !== 'sonuc' || !(v.gorsel || v.gorselGeo)) return v; const { gorsel, gorselGeo, ...rest } = v; return rest; });
  return out;
}
/** Yedekten geri yükler; mevcut verinin tamamı silinir. */
export async function restore(data) {
  if (!data || data.tur !== '4d1a-optik-kurum-yedek') throw new Error('Bu dosya bir optik okuma kurum yedeği değil.');
  // önce dosya denetlenir: bozuk kayıt, mevcut veri silindikten sonra ortaya çıkmasın
  for (const s of STORES) {
    if (data[s] != null && !Array.isArray(data[s])) throw new Error('Yedek dosyası bozuk; mevcut veriler değiştirilmedi.');
    if ((data[s] || []).some((v) => !v || typeof v !== 'object' || Array.isArray(v))) throw new Error('Yedek dosyasında bozuk kayıt var; mevcut veriler değiştirilmedi.');
  }
  const db = await open(), t = db.transaction(STORES, 'readwrite');
  try {
    for (const s of STORES) {
      const st = t.objectStore(s); st.clear();
      for (const v of data[s] || []) st.put(v);
    }
  } catch (err) { console.error(err); t.abort(); throw new Error('Yedek dosyasında bozuk kayıt var; mevcut veriler değiştirilmedi.'); }
  await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('Yedek yüklenemedi; dosyadaki kayıtlar çakışıyor olabilir.')); });
}
/** Bütün kurum verisini siler. */
export async function wipe() {
  const db = await open(), t = db.transaction(STORES, 'readwrite');
  for (const s of STORES) t.objectStore(s).clear();
  await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); });
}
