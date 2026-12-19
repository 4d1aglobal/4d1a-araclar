// Sınav günü kontrol listesi: sınavdan önce ve sonra yapılması gerekenler, kayıtlı verilere bakılarak işaretlenir.
// Saf hesap; DOM'a ve ağa dokunmaz.
import { LET } from '../logic.js';

/**
 * ex: sınav, o: { students, results (sonuç kayıtları), logs (basım kayıtları) }.
 * Döner: [{ evre: 'once'|'sonra', durum: 'tamam'|'eksik'|'bilgi', metin }]
 */
export function examChecklist(ex, { students = [], results = [], logs = [] } = {}) {
  const out = [], add = (evre, durum, metin) => out.push({ evre, durum, metin });
  const n = ex.n || 0, keyOk = (k) => String(k || '').length >= n && Array.from(String(k).slice(0, n)).every((c) => LET.includes(c) || c === '-' || c === ' ');
  const filled = (k) => Array.from(String(k || '').slice(0, n)).filter((c) => LET.includes(c)).length;
  // anahtar
  if (keyOk(ex.keyA) && filled(ex.keyA) === n) add('once', 'tamam', `A cevap anahtarı ${n} sorunun hepsi için girildi.`);
  else add('once', 'eksik', `A cevap anahtarında ${n - filled(ex.keyA)} soru boş. Okumadan önce tamamlayın.`);
  if (ex.booklet) {
    const books = ex.books === 4 ? ['B', 'C', 'D'] : ['B'], miss = books.filter((b) => filled(ex['key' + b]) < n);
    add('once', miss.length ? 'eksik' : 'tamam', miss.length ? `${miss.join(', ')} kitapçığının anahtarı eksik.` : `${books.join(', ')} kitapçık anahtarları girildi${ex.sira ? ' (kitapçık hazırlayıcıdan)' : ''}.`);
  }
  // ders dağılımı
  const secs = ex.sections || [], covered = new Set(); secs.forEach((s) => { for (let q = s.from; q <= s.to; q++) covered.add(q); });
  if (!secs.length) add('once', 'bilgi', 'Ders dağılımı girilmedi; karnede ders netleri çıkmaz.');
  else if (covered.size < n) add('once', 'eksik', `Ders dağılımı ${n} sorunun ${covered.size} tanesini kapsıyor.`);
  else add('once', 'tamam', `${secs.length} ders tanımlı.`);
  const kz = (ex.kazanim || []).filter((c) => String(c || '').trim()).length;
  add('once', kz ? 'tamam' : 'bilgi', kz ? `${kz} soruya kazanım yazıldı.` : 'Kazanım girilmedi; kazanım analizi ve veli sayfasındaki kazanım listesi çıkmaz.');
  // öğrenci listesi
  const nos = students.map((s) => String(s.no)), dup = [...new Set(nos.filter((x, i) => nos.indexOf(x) !== i))];
  if (!students.length) add('once', 'eksik', 'Öğrenci listesi boş; sonuçlar öğrenciyle eşleşmez.');
  else if (dup.length) add('once', 'eksik', `Öğrenci listesinde aynı numara birden çok kez var: ${dup.slice(0, 5).join(', ')}.`);
  else add('once', 'tamam', `Öğrenci listesinde ${students.length} öğrenci var, numaralar tekil.`);
  // salon
  const plan = ex.salon;
  if (!plan) add('once', 'bilgi', 'Salon yerleşimi yapılmadı (isteğe bağlı).');
  else {
    const seated = Object.keys(plan.atama || {}).length, kalan = (plan.kalan || []).length;
    add('once', kalan ? 'eksik' : 'tamam', kalan ? `${kalan} öğrenci salona sığmadı.` : `${seated} öğrenci ${plan.salonlar.length} salona yerleşti.`);
  }
  // basım
  const mine = logs.filter((l) => l.sinavId === ex.id);
  if (ex.sira) add('once', mine.length ? 'tamam' : 'bilgi', mine.length ? `Kitapçıklar ${mine.length} kez basıldı; son basım ${new Date(mine[0].tarih).toLocaleDateString('tr-TR')}.` : 'Kitapçıklar hazırlandı ama basım kaydı yok.');
  // sonra
  if (!results.length) { add('sonra', 'bilgi', 'Henüz okunan kâğıt yok.'); return out; }
  add('sonra', 'tamam', `${results.length} kâğıt okundu.`);
  const byNo = new Set(nos), kayitsiz = results.filter((r) => !byNo.has(String(r.no))).length, kontrol = results.filter((r) => (+r.kontrol || 0) > 0).length;
  if (kontrol) add('sonra', 'eksik', `${kontrol} kâğıtta kontrol bekleyen soru var (Okuma sekmesi, kontrol kuyruğu).`);
  if (kayitsiz) add('sonra', 'eksik', `${kayitsiz} sonuç öğrenci listesinde olmayan numaraya yazılmış (Sonuçlar sekmesinde "Düzelt").`);
  if (!kontrol && !kayitsiz) add('sonra', 'tamam', 'Kontrol bekleyen ya da kayıtsız numaralı kâğıt yok.');
  if (plan) {
    const t = plan.teslim || [], girildi = plan.salonlar.some((_, i) => t[i] != null && t[i] !== '');
    add('sonra', girildi ? 'tamam' : 'bilgi', girildi ? 'Salonlardan teslim alınan kâğıt sayıları girildi (tutmayanlar salon tablosunda).' : 'Salonlardan teslim alınan kâğıt sayılarını tabloya yazın; okunanla karşılaştırılır.');
  }
  if (ex.anahtarDegisim) add('sonra', 'bilgi', `Anahtar okumadan sonra değiştirildi: ${ex.anahtarDegisim.degisen.length} öğrencinin sonucu değişti.`);
  return out;
}
