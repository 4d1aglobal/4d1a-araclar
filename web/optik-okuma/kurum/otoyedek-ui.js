// Kurum sekmesindeki "Otomatik yedek" bölümü ve panelin üstündeki yedek uyarısı.
import { showError, friendlyError } from '../../assets/js/ba.js';
import * as DB from './db.js';
import * as Y from './otoyedek.js';
import { askPassword } from './parola.js';

const $ = (id) => document.getElementById(id);
const fail = (err) => { console.error(err); showError($('kp-error'), err && err.message && /[çğıöşüÇĞİÖŞÜ]/.test(err.message) ? err.message : friendlyError(err)); };
const status = (m) => { $('kp-status').textContent = m; };
const zaman = (t) => new Date(t).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
const boyut = (b) => (b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} MB`);
const ERTELE = 'optik-yedek-ertele', HAFTA = 7 * 864e5;

async function klasorSec() {
  try { return await window.showDirectoryPicker({ id: 'optik-yedek', mode: 'readwrite', startIn: 'documents' }); }
  catch (e) { if (e.name === 'AbortError') return null; throw new Error('Bu klasör açılamadı. Başka bir klasör seçin ya da yeni bir klasör oluşturun.'); }
}
const parolaSor = () => askPassword({ title: 'Otomatik yedeği şifrele', confirm: true, allowEmpty: true,
  text: 'Yedekler öğrenci bilgileri içerir; parola koymanızı öneririz (en az 8 karakter). Parolayı bir yere not edin: bilgisayar değişirse yedekler yalnız bu parolayla açılır. Şifresiz yedek için boş bırakıp Tamam\'a basın.' });

/* ---------- durum ---------- */
async function ciz() {
  const a = await Y.ayarOku(), izin = a ? await Y.izinVar(a.dir).catch(() => false) : false;
  $('oy-ac').textContent = a ? 'Klasörü değiştir' : 'Yedek klasörünü seç';
  $('oy-ac').classList.toggle('ba-btn-primary', !a);
  for (const id of ['oy-simdi', 'oy-parola', 'oy-kapat']) $(id).hidden = !a;
  $('oy-durum').textContent = !a ? 'Otomatik yedek kapalı.'
    : `Otomatik yedek açık. Klasör: ${a.dir.name}. ${a.son ? `Son yedek: ${zaman(a.son)}.` : 'Henüz yedeklenecek kayıt yok.'} ${a.anahtar ? 'Dosyalar şifreli.' : 'Dosyalar şifresiz.'}`;
  await uyari(a, izin);
}
/** Panelin üstündeki uyarı: yedek durduysa ya da uzun süredir hiç yedek alınmadıysa görünür. */
async function uyari(a, izin) {
  let metin = '', dugme = '', is = null, ertele = false;
  if (a && !izin) { metin = 'Otomatik yedek bekliyor: tarayıcı, yedek klasörü için yeniden izin istiyor.'; dugme = 'İzin ver ve yedekle'; is = simdi; }
  else if (a && a.hata) { metin = `${a.hata} Son yedek: ${a.son ? zaman(a.son) : 'yok'}.`; dugme = 'Yeniden dene'; is = simdi; }
  else if (!a && Date.now() - Number(localStorage.getItem(ERTELE) || 0) > HAFTA && (await DB.all('sonuc')).some((r) => !r.ornek)) {
    const k = await DB.get('ayar', 'kurum'), son = k && k.sonYedek ? Date.parse(k.sonYedek) : 0;
    if (Date.now() - son > HAFTA) {
      metin = son ? `Son yedeğin üzerinden ${Math.floor((Date.now() - son) / 864e5)} gün geçti.` : 'Sonuçlarınızın henüz yedeği yok.';
      metin += ' Tarayıcı verisi silinirse ya da bilgisayar bozulursa kayıtlar geri getirilemez.';
      dugme = Y.DESTEK ? 'Otomatik yedeği aç' : 'Yedek bölümünü aç'; ertele = true;
      is = async () => { $('tab-kurum').click(); $('oy-baslik').scrollIntoView({ block: 'center' }); $(Y.DESTEK ? 'oy-ac' : 'ku-backup').focus({ preventScroll: true }); };
    }
  }
  $('oy-uyari').hidden = !metin; $('oy-uyari-metin').textContent = metin; $('oy-uyari-is').textContent = dugme; $('oy-uyari-sonra').hidden = !ertele;
  $('oy-uyari-is').onclick = () => is().catch(fail);
}

/* ---------- işlemler ---------- */
async function bagla() {
  const dir = await klasorSec(); if (!dir) return;
  const adlar = await Y.adlariOku(dir);
  const bos = !(await DB.all('ogrenci')).length && !(await DB.all('sinav')).length;
  const pw = await parolaSor(); if (pw === null) return;
  sonucYaz(await Y.baslat(dir, pw));
  await ciz();
  // yeni bilgisayar ya da silinmiş tarayıcı verisi: klasördeki yedekler hemen önerilir
  if (bos && adlar.length) { await listele(dir); status('Bu klasörde daha önce alınmış yedekler var. Kayıtlarınızı geri getirmek için listeden birini seçin.'); }
}
function sonucYaz(s) {
  if (s === 'yazildi') status('Yedek klasöre yazıldı ve geri okunarak denetlendi.');
  else if (s === 'bos') status('Otomatik yedek açık. Kayıt eklediğinizde yedekleme kendiliğinden başlar.');
  else if (s === 'izin') status('Klasör izni verilmedi; otomatik yedek bekliyor.');
  else if (s === 'hata') status('Yedek yazılamadı.');
}
async function simdi() {
  const a = await Y.ayarOku(); if (!a) return;
  await Y.izinIste(a.dir); sonucYaz(await Y.yedekle()); await ciz();
}
async function parolaDegistir() {
  const a = await Y.ayarOku(); if (!a) return;
  if (!(await Y.izinIste(a.dir))) { sonucYaz('izin'); return; }
  const pw = await parolaSor(); if (pw === null) return;
  sonucYaz(await Y.baslat(a.dir, pw)); await ciz();
  status(`${pw ? 'Yeni yedekler yeni parolayla şifrelenecek.' : 'Yeni yedekler şifresiz yazılacak.'} Eski dosyalar eski hâliyle kalır.`);
}

/* ---------- klasörden geri yükleme ---------- */
async function listele(dir) {
  const list = [];
  // kilit: bu bilgisayar o sırada yedek yazıyorsa bitmesi beklenir; başka bilgisayarın yazmakta olduğu dosya atlanır
  await Y.kilitli(async () => {
    for (const ad of await Y.adlariOku(dir)) {
      try {
        const h = await dir.getFileHandle(ad), f = await h.getFile();
        if (f.size) list.push({ ...Y.adCoz(ad), h, size: f.size }); // boş dosya: yazılırken yarım kalmış
      } catch (e) { if (e.name !== 'NotFoundError') throw e; }
    }
  });
  list.sort((x, y) => y.t - x.t);
  $('oy-satirlar').replaceChildren(...list.map((x, i) => {
    const tr = document.createElement('tr'), td = (t) => { const c = document.createElement('td'); c.append(t); return c; }, b = document.createElement('button');
    b.type = 'button'; b.className = 'kp-link'; b.textContent = 'Geri yükle'; b.setAttribute('aria-label', `${zaman(x.t)} yedeğini geri yükle`);
    b.addEventListener('click', async () => { try { window.dispatchEvent(new CustomEvent('kp-geri-yukle', { detail: await x.h.getFile() })); } catch (e) { fail(new Error('Yedek dosyası okunamadı.')); } });
    tr.append(td(zaman(x.t) + (i ? '' : ' (en yeni)')), td(x.once ? 'Geri yükleme öncesi' : 'Otomatik'), td(x.sifreli ? 'Evet' : 'Hayır'), td(boyut(x.size)), td(b));
    return tr;
  }));
  $('oy-liste').hidden = !list.length;
  if (!list.length) status('Bu klasörde otomatik yedek dosyası bulunamadı. İndirdiğiniz yedek için "Yedekten geri yükle" düğmesini kullanın.');
}
async function geriGetir() {
  const a = await Y.ayarOku();
  const dir = a ? a.dir : await klasorSec(); if (!dir) return;
  if (!(await Y.izinIste(dir))) { sonucYaz('izin'); return; }
  await listele(dir);
}

if (Y.DESTEK) {
  const bagli = { 'oy-ac': bagla, 'oy-simdi': simdi, 'oy-parola': parolaDegistir, 'oy-geri': geriGetir,
    'oy-kapat': async () => { await Y.kapat(); $('oy-liste').hidden = true; status('Otomatik yedek kapatıldı. Klasördeki dosyalar duruyor.'); } };
  for (const [id, fn] of Object.entries(bagli)) $(id).addEventListener('click', () => { showError($('kp-error'), null); fn().catch((e) => fail(e.name === 'NotFoundError' ? new Error('Yedek klasörüne ulaşılamıyor. USB bellek ya da ağ klasörüyse takılı ve açık olduğundan emin olun.') : e)); });
  Y.izle();
} else { $('oy-dugmeler').hidden = true; $('oy-durum').textContent = 'Bu tarayıcı klasöre kendiliğinden yazamıyor. Otomatik yedek için Chrome ya da Edge kullanın; burada yedeği aşağıdaki düğmeyle elle indirin.'; }

$('oy-uyari-sonra').addEventListener('click', () => { localStorage.setItem(ERTELE, Date.now()); $('oy-uyari').hidden = true; });
const yenile = () => (Y.DESTEK ? ciz() : uyari(null, false)).catch(console.error);
window.addEventListener('kp-otoyedek', yenile);
$('tab-kurum').addEventListener('click', yenile);
yenile();
