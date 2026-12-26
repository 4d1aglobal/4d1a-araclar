// Deneme sınırı ve lisans: tek sınav sayfası ile kurum paneli aynı hakkı paylaşır.
// Deneme TRIAL_SHEETS kâğıttır ve bütün özellikler açıktır. Hak bitince yalnızca yeni kâğıt okuma ve cihaz dosyası
// aktarma durur; kayıtlı öğrenciler, sonuçlar, karneler ve yedek her zaman açılır ve indirilir, okunmuş kâğıt yeniden okutulabilir.
// Sayaç yalnızca bu tarayıcıda durur, hiçbir yere gönderilmez.
import { activate, licenseStatus, release, storedCode, CODE_STORAGE_KEY, PUBLIC_KEYS } from './kurum/lisans.js';

/** Lisanssız okunabilecek kâğıt sayısı (kullanıcı kararı, 26.12.2026). */
export const TRIAL_SHEETS = 100;
const USED_KEY = 'optik-deneme', SEEN_KEY = 'optik-deneme-iz', EVENT = 'optik-erisim';
const WHATSAPP = 'https://wa.me/905354105721?text=' + encodeURIComponent('Merhaba, optik okuma programı için lisans almak istiyorum.');

let lic = null, memUsed = 0, memSeen = [], pending = null;
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const changed = () => window.dispatchEvent(new Event(EVENT));

/** Sınır yalnızca lisans doğrulama anahtarı tanımlıyken uygulanır; anahtar yoksa lisans da verilemez. */
export const limitActive = () => PUBLIC_KEYS.length > 0;
export const license = () => lic;
export const licensed = () => !!(lic && lic.ok);
export const licenseCode = storedCode;

/** Lisans henüz denetleniyorsa bekler: lisanslı kullanıcıya açılış anında yanlışlıkla "deneme bitti" denmesin. */
export const licenseReady = () => pending || loadLicense();
const apply = (v) => { lic = v; changed(); return v; };
/** Kayıtlı lisansı doğrular. */
export function loadLicense() { pending = licenseStatus(apply).then(apply); return pending; }
/** Yazılan kodu bu bilgisayarda açar; kod geçersizse yüklü lisans olduğu gibi kalır. */
export const openLicense = async (code) => apply(await activate(code));
export async function dropLicense() { await release(); apply(null); }

export const usedSheets = () => Math.max(memUsed, parseInt(read(USED_KEY), 10) || 0);
/** Okunabilecek kâğıt sayısı: lisanslıysa ya da sınır kapalıysa sonsuz. */
export const remaining = () => (!limitActive() || licensed() ? Infinity : Math.max(0, TRIAL_SHEETS - usedSheets()));
/* Hakka sayılan sayfaların parmak izi: aynı dosya yeniden okutulunca hak düşmez, hak bitmişse de okunur. Yalnızca özet
   değerlerdir (görüntü ya da kişisel veri içermez) ve bu tarayıcıda durur. */
const seenList = () => { try { const l = JSON.parse(read(SEEN_KEY)); return Array.isArray(l) ? l : memSeen; } catch { return memSeen; } };
export const sheetSeen = (iz) => !!iz && seenList().includes(iz);
export const anySeen = () => seenList().length > 0;
/** "Bütün verileri sil" ile birlikte izler de silinir; kullanılan hak geri gelmez. */
export function forgetSheets() { memSeen = []; try { localStorage.removeItem(SEEN_KEY); } catch { /* depolama kapalı */ } }
/** Okunan kâğıtları deneme hakkından düşer; lisanslı kullanımda ve daha önce sayılan sayfada (iz) sayılmaz. */
export function countSheets(n = 1, iz = '') {
  if (n < 1 || remaining() === Infinity || sheetSeen(iz)) return;
  if (iz) { memSeen = [...seenList(), iz].slice(-TRIAL_SHEETS); try { localStorage.setItem(SEEN_KEY, JSON.stringify(memSeen)); } catch { /* bu sayfa boyunca bellekte durur */ } }
  memUsed = usedSheets() + n;
  try { localStorage.setItem(USED_KEY, String(memUsed)); } catch { /* depolama kapalı: bu sayfa boyunca bellekte sayılır */ }
  changed();
}
export function limitMessage() {
  const why = lic && !lic.ok ? `${lic.mesaj} ` : '';
  return `${why}${TRIAL_SHEETS} kâğıtlık ücretsiz deneme bitti. Okumaya devam etmek için kurum lisansı gerekir (WhatsApp 0535 410 57 21). Kayıtlı sonuçlarınız silinmez; görmeye, indirmeye ve daha önce okuttuğunuz kâğıtları yeniden okutmaya devam edebilirsiniz.`;
}

/** Lisanslı öğrenci sınırı (denemede öğrenci sınırı yoktur). Mezunlar sayılmaz. */
export function studentRoom(students) {
  const cap = licensed() ? Number(lic.data.ogrenci) || 0 : 0;
  return cap ? Math.max(0, cap - activeStudents(students)) : Infinity;
}
export const activeStudents = (students) => students.filter((s) => !/^mezun/i.test(s.sinif || '')).length;
export const studentMessage = () => `lisansınız ${lic.data.ogrenci} öğrenciye kadar. Daha büyük paket için 4D1A ile iletişime geçin.`;

/** Kalan hakkı ve lisans bağlantılarını gösteren kutu; lisanslıysa ya da sınır kapalıysa gizlenir. onLicense: lisans kodunun yazıldığı yer. */
export function mountTrialBox(box, onLicense) {
  const text = document.createElement('span'), buy = document.createElement('a'), load = document.createElement(typeof onLicense === 'string' ? 'a' : 'button');
  buy.className = load.className = 'ba-btn'; buy.href = WHATSAPP; buy.rel = 'noopener'; buy.target = '_blank'; buy.textContent = 'Lisans alın (WhatsApp)';
  load.textContent = 'Lisans kodum var';
  if (typeof onLicense === 'string') load.href = onLicense; else { load.type = 'button'; load.addEventListener('click', onLicense); }
  const acts = document.createElement('div'); acts.className = 'ba-actions'; acts.append(buy, load);
  box.style.flexWrap = 'wrap'; box.append(text, acts);
  const draw = () => {
    const left = remaining(); box.hidden = left === Infinity; if (box.hidden) return;
    text.textContent = left ? `${lic && !lic.ok ? lic.mesaj + ' ' : ''}Deneme sürümü: ${TRIAL_SHEETS} kâğıttan ${left} kâğıt hakkınız kaldı. Bütün özellikler açık.` : limitMessage();
  };
  window.addEventListener(EVENT, draw);
  window.addEventListener('storage', (e) => { if (e.key === USED_KEY) draw(); else if (e.key === CODE_STORAGE_KEY) loadLicense(); });
  draw();
}
