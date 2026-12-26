// Otomatik yedek: kurum verisi değiştikçe kullanıcının seçtiği klasöre dosya yazar. Dosyalar bilgisayardan (ya da seçilen
// USB bellek/ağ klasöründen) çıkmaz; hiçbir şey sunucuya gönderilmez. Ekran kısmı otoyedek-ui.js dosyasındadır.
//
// Ayar, kurum verisinden ayrı bir veritabanında durur: "optik-kurum" geri yüklenirken tümüyle silinip yazılır, klasör
// bağlantısı ise JSON'a çevrilemez. Parola saklanmaz; yalnızca paroladan türetilen ve dışarı aktarılamayan anahtar saklanır.
import * as DB from './db.js';

export const DESTEK = typeof window !== 'undefined' && 'showDirectoryPicker' in window;
const BEKLIYOR = 'optik-yedek-bekliyor';
const GUN = 864e5, SAAT = 36e5;
const SUKUNET = 20e3, EN_GEC = 120e3, YENIDEN = 300e3; // son değişiklikten 20 sn sonra, sürekli çalışmada en geç 2 dk'da bir; hatada 5 dk

/* ---------- dosya adları ve saklama kuralı (saf) ---------- */
const AD = /^optik-otomatik-yedek-([a-z0-9]{4})-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)(-geri-yukleme-oncesi)?(-sifreli)?\.json$/;
const iki = (n) => String(n).padStart(2, '0');
export function dosyaAdi(kod, t, { once = false, sifreli = false } = {}) {
  const d = new Date(t);
  return `optik-otomatik-yedek-${kod}-${d.getFullYear()}${iki(d.getMonth() + 1)}${iki(d.getDate())}-${iki(d.getHours())}${iki(d.getMinutes())}${iki(d.getSeconds())}${once ? '-geri-yukleme-oncesi' : ''}${sifreli ? '-sifreli' : ''}.json`;
}
/** Otomatik yedek dosyasının adını çözer; başka bir dosyaysa null. */
export function adCoz(ad) {
  const m = AD.exec(ad); if (!m) return null;
  return { ad, kod: m[1], t: new Date(+m[2], m[3] - 1, +m[4], +m[5], +m[6], +m[7]).getTime(), once: !!m[8], sifreli: !!m[9] };
}
/**
 * Silinecek eski yedekler. Kalanlar: en yeni 10 dosya, son 2 günde her saatin sonuncusu, son 30 günde her günün sonuncusu
 * ve son 30 günün "geri yükleme öncesi" dosyaları. Yalnız bu bilgisayarın (kod) dosyalarına bakar.
 */
export function silinecekler(adlar, kod, simdi) {
  const list = adlar.map(adCoz).filter((x) => x && x.kod === kod).sort((a, b) => b.t - a.t), saat = new Set(), gun = new Set();
  return list.filter((x, i) => {
    const d = new Date(x.t), yas = simdi - x.t, g = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`, s = `${g}-${d.getHours()}`;
    const saatin = !saat.has(s), gunun = !gun.has(g); saat.add(s); gun.add(g);
    return !(i < 10 || (x.once && yas < 30 * GUN) || (saatin && yas < 48 * SAAT) || (gunun && yas < 30 * GUN));
  }).map((x) => x.ad);
}

/* ---------- ayar deposu ---------- */
let dbp = null;
function ac() {
  return (dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open('optik-yedek', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('ayar');
    r.onsuccess = () => res(r.result); r.onerror = () => { dbp = null; rej(r.error); };
  }));
}
async function depo(mode, fn) {
  const t = (await ac()).transaction('ayar', mode), q = fn(t.objectStore('ayar'));
  return new Promise((res, rej) => { t.oncomplete = () => res(q.result); t.onerror = t.onabort = () => rej(t.error); });
}
export const ayarOku = async () => (await depo('readonly', (s) => s.get('ayar'))) || null;
const ayarYaz = (a) => depo('readwrite', (s) => s.put(a, 'ayar'));
const ayarSil = () => depo('readwrite', (s) => s.delete('ayar'));

export const kilitli = (fn) => (navigator.locks ? navigator.locks.request('optik-otoyedek', fn) : fn()); // iki sekme aynı anda yazmasın
const duyur = () => window.dispatchEvent(new Event('kp-otoyedek'));

/* ---------- bekleyen değişiklik işareti ---------- */
// localStorage'da durur: sayfa yedek yazılamadan kapanırsa sonraki açılışta tamamlanır
let bellek = '';
const isaret = () => { try { return localStorage.getItem(BEKLIYOR) || ''; } catch { return bellek; } };
const isaretle = (v) => { bellek = v; try { if (v) localStorage.setItem(BEKLIYOR, v); else localStorage.removeItem(BEKLIYOR); } catch { /* depolama kapalı */ } };

/* ---------- yazma ---------- */
export const izinVar = async (dir) => !dir.queryPermission || (await dir.queryPermission({ mode: 'readwrite' })) === 'granted';
export async function izinIste(dir) { return (await izinVar(dir)) || (await dir.requestPermission({ mode: 'readwrite' })) === 'granted'; }

export async function adlariOku(dir) {
  const out = []; for await (const [ad, h] of dir.entries()) if (h.kind === 'file' && adCoz(ad)) out.push(ad); return out;
}
const bosMu = (d) => !['ogrenci', 'sinav', 'sonuc', 'form'].some((k) => d[k].length);

function hataMetni(e) {
  if (e.name === 'NotFoundError') return 'Yedek klasörüne ulaşılamıyor. USB bellek ya da ağ klasörüyse takılı ve açık olduğundan emin olun.';
  if (e.name === 'QuotaExceededError') return 'Yedek klasöründe yer kalmadı.';
  if (e.name === 'NotAllowedError' || e.name === 'NoModificationAllowedError') return 'Yedek klasörüne yazma izni yok.';
  return 'Otomatik yedek yazılamadı.';
}

/** Dosyayı yazar ve geri okuyarak denetler; yarım kalan ya da tutmayan dosya klasörde bırakılmaz. */
async function yazDenetle(dir, ad, govde) {
  const h = await dir.getFileHandle(ad, { create: true });
  try {
    const w = await h.createWritable(); await w.write(govde); await w.close();
    if (await (await h.getFile()).text() !== govde) throw new Error('Yazılan yedek geri okununca tutmadı.');
  } catch (e) { await dir.removeEntry(ad).catch(() => {}); throw e; }
}

/**
 * Yedeği klasöre yazar. Döner: 'yazildi', 'bos' (yedeklenecek kayıt yok), 'kapali', 'izin' (tarayıcı izni yeniden istiyor) ya da 'hata'.
 * Boş veri hiçbir zaman yedeklenmez: silinmiş bir depo eski yedekleri dışarı itemesin.
 */
export function yedekle({ once = false } = {}) {
  return kilitli(async () => {
    const a = await ayarOku(); if (!a) return 'kapali';
    let sonuc = 'yazildi';
    try {
      if (!(await izinVar(a.dir))) sonuc = 'izin';
      else {
        const im = isaret(), d = await DB.backup();
        if (bosMu(d)) { isaretle(''); return 'bos'; }
        const simdi = Date.now(), ad = dosyaAdi(a.kod, simdi, { once, sifreli: !!a.anahtar });
        await yazDenetle(a.dir, ad, JSON.stringify(a.anahtar ? await DB.encryptWithKey(d, a.anahtar, a.tuz) : d));
        a.son = simdi; a.hata = '';
        if (isaret() === im) isaretle(''); // yazarken gelen değişiklik sıradaki yedeği bekler
        // eskileri temizleme yedeğin kendisini başarısız saymaz
        try { for (const eski of silinecekler(await adlariOku(a.dir), a.kod, simdi)) await a.dir.removeEntry(eski); } catch (e) { console.warn(e); }
      }
    } catch (e) { console.error(e); a.hata = hataMetni(e); sonuc = 'hata'; }
    await ayarYaz(a); duyur();
    return sonuc;
  });
}

/* ---------- açma, kapama ---------- */
/** Klasörü bağlar. pw boşsa dosyalar şifresiz yazılır. */
export async function baslat(dir, pw) {
  const k = pw ? await DB.backupKey(pw) : null;
  await kilitli(async () => {
    const eski = await ayarOku();
    await ayarYaz({ dir, kod: eski ? eski.kod : Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join(''), anahtar: k && k.key, tuz: k && k.salt, son: 0, hata: '' });
  });
  return yedekle();
}
export async function kapat() { await kilitli(ayarSil); duyur(); }

/** Şifreli yedeği bu bilgisayardaki anahtarla açmayı dener (parola sormadan). Olmuyorsa null. */
export async function anahtarlaAc(enc) {
  try { const a = await ayarOku(); return a && a.anahtar ? await DB.decryptWithKey(enc, a.anahtar, a.tuz) : null; } catch { return null; }
}

/* ---------- zamanlama ---------- */
let zaman = 0, ilk = 0;
function planla(ms) {
  clearTimeout(zaman);
  zaman = setTimeout(async () => { ilk = 0; const s = await yedekle().catch(() => 'hata'); if (s === 'hata') planla(YENIDEN); else if (s === 'yazildi' && isaret()) planla(SUKUNET); }, ms);
}
function degisti() {
  isaretle(`${Date.now()}-${Math.random()}`);
  ilk ||= Date.now();
  planla(Math.max(0, Math.min(SUKUNET, ilk + EN_GEC - Date.now())));
}
export function izle() {
  window.addEventListener('kp-db-yazildi', (e) => {
    // "Bütün verileri sil": klasör bağlantısı ve anahtar da unutulur; klasördeki dosyalara dokunulmaz
    if (e.detail === 'silindi') { clearTimeout(zaman); ilk = 0; isaretle(''); kapat().catch(console.error); return; }
    degisti();
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && isaret()) planla(0); });
  if (isaret()) planla(3000);
}
