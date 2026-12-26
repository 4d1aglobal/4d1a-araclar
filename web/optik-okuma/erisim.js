// Deneme sınırı ve lisans: tek sınav sayfası ile kurum paneli aynı hakkı paylaşır.
// Deneme TRIAL_SHEETS kâğıttır ve bütün özellikler açıktır. Hak bitince yalnızca yeni kâğıt okuma ve cihaz dosyası
// aktarma durur; kayıtlı öğrenciler, sonuçlar, karneler ve yedek her zaman açılır ve indirilir.
// Sayaç yalnızca bu tarayıcıda durur, hiçbir yere gönderilmez.
import { licenseStatus, PUBLIC_KEYS } from './kurum/lisans.js';

/** Lisanssız okunabilecek kâğıt sayısı (kullanıcı kararı, 26.12.2026). */
export const TRIAL_SHEETS = 100;
const USED_KEY = 'optik-deneme', LIC_KEY = 'optik-lisans', EVENT = 'optik-erisim';
const WHATSAPP = 'https://wa.me/905354105721?text=' + encodeURIComponent('Merhaba, optik okuma programı için lisans almak istiyorum.');

let lic = null, memUsed = 0, pending = null;
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const changed = () => window.dispatchEvent(new Event(EVENT));

/** Sınır yalnızca lisans doğrulama anahtarı tanımlıyken uygulanır; anahtar yoksa lisans da verilemez. */
export const limitActive = () => PUBLIC_KEYS.length > 0;
export const license = () => lic;
export const licensed = () => !!(lic && lic.ok);
export const licenseText = () => read(LIC_KEY);

/** Lisans henüz denetleniyorsa bekler: lisanslı kullanıcıya açılış anında yanlışlıkla "deneme bitti" denmesin. */
export const licenseReady = () => pending || loadLicense();
/** Lisansı depodan okuyup doğrular. */
export function loadLicense() { pending = checkLicense(); return pending; }
async function checkLicense() {
  const text = licenseText();
  lic = text ? await licenseStatus(text) : null;
  changed();
  return lic;
}
/** Lisansı bu tarayıcıya yazar ve doğrular. Yedeğe girmez: her bilgisayar kendi lisansını yükler. */
export async function saveLicense(raw) {
  try { localStorage.setItem(LIC_KEY, raw); } catch { throw new Error('Lisans kaydedilemedi: tarayıcı depolaması kapalı ya da dolu. Gizli pencerede olabilirsiniz.'); }
  return loadLicense();
}
export function dropLicense() { try { localStorage.removeItem(LIC_KEY); } catch { /* depolama kapalı */ } lic = null; changed(); }

export const usedSheets = () => Math.max(memUsed, parseInt(read(USED_KEY), 10) || 0);
/** Okunabilecek kâğıt sayısı: lisanslıysa ya da sınır kapalıysa sonsuz. */
export const remaining = () => (!limitActive() || licensed() ? Infinity : Math.max(0, TRIAL_SHEETS - usedSheets()));
/** Okunan kâğıtları deneme hakkından düşer; lisanslı kullanımda sayılmaz. */
export function countSheets(n = 1) {
  if (n < 1 || remaining() === Infinity) return;
  memUsed = usedSheets() + n;
  try { localStorage.setItem(USED_KEY, String(memUsed)); } catch { /* depolama kapalı: bu sayfa boyunca bellekte sayılır */ }
  changed();
}
export function limitMessage() {
  const why = lic && !lic.ok ? `${lic.mesaj} ` : '';
  return `${why}${TRIAL_SHEETS} kâğıtlık ücretsiz deneme bitti. Okumaya devam etmek için kurum lisansı gerekir (WhatsApp 0535 410 57 21). Kayıtlı sonuçlarınız silinmez; görmeye ve indirmeye devam edebilirsiniz.`;
}

/** Lisanslı öğrenci sınırı (denemede öğrenci sınırı yoktur). Mezunlar sayılmaz. */
export function studentRoom(students) {
  const cap = licensed() ? Number(lic.data.ogrenci) || 0 : 0;
  return cap ? Math.max(0, cap - activeStudents(students)) : Infinity;
}
export const activeStudents = (students) => students.filter((s) => !/^mezun/i.test(s.sinif || '')).length;
export const studentMessage = () => `lisansınız ${lic.data.ogrenci} öğrenciye kadar. Daha büyük paket için 4D1A ile iletişime geçin.`;

/** Kalan hakkı ve lisans bağlantılarını gösteren kutu; lisanslıysa ya da sınır kapalıysa gizlenir. onLicense: lisans yükleme yeri. */
export function mountTrialBox(box, onLicense) {
  const text = document.createElement('span'), buy = document.createElement('a'), load = document.createElement(typeof onLicense === 'string' ? 'a' : 'button');
  buy.className = load.className = 'ba-btn'; buy.href = WHATSAPP; buy.rel = 'noopener'; buy.target = '_blank'; buy.textContent = 'Lisans alın (WhatsApp)';
  load.textContent = 'Lisans dosyam var';
  if (typeof onLicense === 'string') load.href = onLicense; else { load.type = 'button'; load.addEventListener('click', onLicense); }
  const acts = document.createElement('div'); acts.className = 'ba-actions'; acts.append(buy, load);
  box.style.flexWrap = 'wrap'; box.append(text, acts);
  const draw = () => {
    const left = remaining(); box.hidden = left === Infinity; if (box.hidden) return;
    text.textContent = left ? `${lic && !lic.ok ? lic.mesaj + ' ' : ''}Deneme sürümü: ${TRIAL_SHEETS} kâğıttan ${left} kâğıt hakkınız kaldı. Bütün özellikler açık.` : limitMessage();
  };
  window.addEventListener(EVENT, draw);
  window.addEventListener('storage', (e) => { if (e.key === USED_KEY) draw(); else if (e.key === LIC_KEY) loadLicense(); });
  draw();
}
