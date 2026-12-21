// Hazır sınav şablonları ve puan türleri. Puan katsayıları sitedeki puan hesaplama araçlarının
// parametre dosyalarından okunur (../../lgs-puan-hesapla/parametreler.json gibi); böylece aynı
// sınav için iki araç farklı sonuç vermez. Resmî puanlar standart sapmayla hesaplandığından
// buradaki puanlar YAKLAŞIKTIR ve arayüzde öyle gösterilir.

/** Şablonlar: soru sayısı, şık, yanlış kuralı, ders aralıkları, puan türü. */
export const TEMPLATES = [
  { id: 'serbest', ad: 'Serbest (kendim tanımlarım)', n: 40, choices: 5, penalty: 4, sections: [], puan: null },
  { id: 'lgs', ad: 'LGS denemesi (90 soru)', n: 90, choices: 4, penalty: 3, puan: 'lgs',
    sections: [['Türkçe', 1, 20, 'turkce'], ['İnkılap Tarihi', 21, 30, 'inkilap'], ['Din Kültürü', 31, 40, 'din'], ['İngilizce', 41, 50, 'ingilizce'], ['Matematik', 51, 70, 'mat'], ['Fen Bilimleri', 71, 90, 'fen']] },
  { id: 'tyt', ad: 'TYT denemesi (120 soru)', n: 120, choices: 5, penalty: 4, puan: 'tyt',
    sections: [['Türkçe', 1, 40, 'turkce'], ['Sosyal Bilimler', 41, 60, 'sosyal'], ['Temel Matematik', 61, 100, 'mat'], ['Fen Bilimleri', 101, 120, 'fen']] },
  { id: 'ayt-say', ad: 'AYT Sayısal (80 soru)', n: 80, choices: 5, penalty: 4, puan: 'ayt-say',
    sections: [['Matematik', 1, 40, 'mat'], ['Fizik', 41, 54, 'fizik'], ['Kimya', 55, 67, 'kimya'], ['Biyoloji', 68, 80, 'biyoloji']] },
  { id: 'ayt-ea', ad: 'AYT Eşit Ağırlık (80 soru)', n: 80, choices: 5, penalty: 4, puan: 'ayt-ea',
    sections: [['Edebiyat', 1, 24, 'edebiyat'], ['Tarih-1', 25, 34, 'tarih1'], ['Coğrafya-1', 35, 40, 'cografya1'], ['Matematik', 41, 80, 'mat']] },
  { id: 'ayt-soz', ad: 'AYT Sözel (80 soru)', n: 80, choices: 5, penalty: 4, puan: 'ayt-soz',
    sections: [['Edebiyat', 1, 24, 'edebiyat'], ['Tarih-1', 25, 34, 'tarih1'], ['Coğrafya-1', 35, 40, 'cografya1'], ['Tarih-2', 41, 51, 'tarih2'], ['Coğrafya-2', 52, 62, 'cografya2'], ['Felsefe Grubu', 63, 74, 'felsefe'], ['Din Kültürü', 75, 80, 'din']] },
  { id: 'kpss', ad: 'KPSS Genel Yetenek - Genel Kültür (120 soru)', n: 120, choices: 5, penalty: 4, puan: 'kpss',
    sections: [['Türkçe', 1, 30, 'turkce'], ['Matematik', 31, 60, 'mat'], ['Tarih', 61, 87, 'tarih'], ['Coğrafya', 88, 105, 'cografya'], ['Vatandaşlık', 106, 114, 'vatandaslik'], ['Güncel Bilgiler', 115, 120, 'guncel']] },
  // ALES ve DGS: ÖSYM'nin 2026-ALES/1 ve 2026-DGS temel soru kitapçıklarında sıra Sayısal (50) → Sözel (50).
  // Kitapçıkta her test 1'den numaralanır; burada Sözel'in 1. sorusu 51. sorudur (cevap anahtarı da bu sırayla girilir).
  { id: 'ales', ad: 'ALES (100 soru)', n: 100, choices: 5, penalty: 4, puan: 'ales-ea',
    sections: [['Sayısal', 1, 50, 'sayisal'], ['Sözel', 51, 100, 'sozel']] },
  { id: 'dgs', ad: 'DGS (100 soru)', n: 100, choices: 5, penalty: 4, puan: 'dgs-ea',
    sections: [['Sayısal', 1, 50, 'sayisal'], ['Sözel', 51, 100, 'sozel']] },
  { id: 'yds', ad: 'YDS / YÖKDİL (80 soru)', n: 80, choices: 5, penalty: 0, puan: 'yds',
    sections: [['Yabancı Dil', 1, 80, 'yds']] },
  { id: 'ayt-dil', ad: 'AYT Yabancı Dil (80 soru)', n: 80, choices: 5, penalty: 4, puan: null,
    sections: [['Yabancı Dil', 1, 80, '']] },
  { id: 'ara-sinif', ad: 'Ara sınıf denemesi (5-7. sınıf, 60 soru)', n: 60, choices: 4, penalty: 0, puan: null,
    sections: [['Türkçe', 1, 15, ''], ['Matematik', 16, 30, ''], ['Fen Bilimleri', 31, 45, ''], ['Sosyal Bilgiler', 46, 60, '']] },
];
export const tplById = (id) => TEMPLATES.find((t) => t.id === id) || TEMPLATES[0];
/** Şablonun ders aralıklarını "Ad baş-son" satırlarına çevirir (sınav formundaki kutu için). */
export const sectionsText = (t) => t.sections.map((s) => `${s[0]} ${s[1]}-${s[2]}`).join('\n');

export const SCORE_TYPES = {
  lgs: { ad: 'LGS puanı (yaklaşık)', dosya: 'lgs-puan-hesapla' },
  tyt: { ad: 'TYT puanı (yaklaşık)', dosya: 'tyt-puan-hesapla' },
  'ayt-say': { ad: 'AYT SAY puanı (yaklaşık; taban puan dahil, TYT katkısı hariç)', dosya: 'ayt-puan-hesapla', alan: 'say' },
  'ayt-ea': { ad: 'AYT EA puanı (yaklaşık; taban puan dahil, TYT katkısı hariç)', dosya: 'ayt-puan-hesapla', alan: 'ea' },
  'ayt-soz': { ad: 'AYT SÖZ puanı (yaklaşık; taban puan dahil, TYT katkısı hariç)', dosya: 'ayt-puan-hesapla', alan: 'soz' },
  kpss: { ad: 'KPSS P3 (yaklaşık)', dosya: 'kpss-puan-hesapla' },
  'ales-say': { ad: 'ALES SAY (yaklaşık)', dosya: 'ales-puan-hesapla', tur: 'say' },
  'ales-ea': { ad: 'ALES EA (yaklaşık)', dosya: 'ales-puan-hesapla', tur: 'ea' },
  'ales-soz': { ad: 'ALES SÖZ (yaklaşık)', dosya: 'ales-puan-hesapla', tur: 'soz' },
  'dgs-say': { ad: 'DGS SAY (yaklaşık, ÖBP hariç)', dosya: 'dgs-puan-hesapla', tur: 'say' },
  'dgs-ea': { ad: 'DGS EA (yaklaşık, ÖBP hariç)', dosya: 'dgs-puan-hesapla', tur: 'ea' },
  'dgs-soz': { ad: 'DGS SÖZ (yaklaşık, ÖBP hariç)', dosya: 'dgs-puan-hesapla', tur: 'soz' },
  yds: { ad: 'YDS puanı', dosya: 'yds-puan-hesapla' },
};

const cache = new Map();
/** Puan türünün parametre dosyasını aynı siteden okur. */
export async function loadParams(type) {
  const t = SCORE_TYPES[type]; if (!t) return null;
  if (!cache.has(t.dosya)) cache.set(t.dosya, fetch(new URL(`../../${t.dosya}/parametreler.json`, import.meta.url)).then((r) => { if (!r.ok) throw new Error('Puan parametreleri okunamadı.'); return r.json(); }));
  return cache.get(t.dosya);
}

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/**
 * Ders netlerinden yaklaşık puan. nets: { dersKodu: net } (ders kodu şablondaki dördüncü alan).
 * P: puan türünün parametre dosyası. Döner: sayı ya da null (şart sağlanmıyorsa).
 */
export function scoreOf(type, nets, P) {
  if (!P) return null;
  // Negatif ders neti puan hesabında 0 sayılır: eksi net, öteki derslerin katkısını azaltmasın. Bu, resmî hesabın
  // birebir kopyası değildir; ÖSYM/MEB puanları standart puana dayanır, buradaki değer yalnızca tahmindir.
  const n = (id) => Math.max(0, nets[id] || 0);
  if (type === 'lgs') {
    const w = P.dersler.reduce((s, c) => s + n(c.id) * c.katsayi, 0), max = P.dersler.reduce((s, c) => s + c.soru * c.katsayi, 0);
    return P.olcek.min + (P.olcek.max - P.olcek.min) * (w / max);
  }
  if (type === 'tyt') {
    const sart = P.min_net_sart; if (sart && !sart.ders.some((d) => (nets[d] || 0) >= sart.net)) return null;
    return clamp(P.tyt.taban + P.tyt.dersler.reduce((s, c) => s + n(c.id) * c.agirlik, 0), P.olcek.min, P.olcek.max);
  }
  if (type.startsWith('ayt-')) {
    const al = P.ayt.alanlar[SCORE_TYPES[type].alan]; if (!al) return null;
    if (!al.dersler.some((c) => (nets[c.id] || 0) >= 0.5)) return null;
    return clamp(P.tyt.taban + al.dersler.reduce((s, c) => s + n(c.id) * c.agirlik, 0), P.olcek.min, P.olcek.max);
  }
  // Kural (tek ölçüt): puan, kurumların öğrencilerine düzenli deneme olarak uyguladığı ve kurum içi sıralama ile gelişim
  // takibi için kullandığı sınavlarda (LGS, TYT, AYT) tahmini olarak gösterilir. Yetişkinlerin başvuru sınavlarında
  // (KPSS, ALES, DGS) puanın kendisi iş, lisansüstü ve geçiş başvurusunda sabit bir eşikle karşılaştırılır; aday kitlesi
  // kurumun öğrencilerinden çok farklıdır ve tahmin kalibre edilmemiştir. Bu sınavlarda yalnızca net gösterilir.
  if (type === 'kpss' || type.startsWith('ales-') || type.startsWith('dgs-')) return null;
  if (type === 'kpss') {
    const t = P.puanTurleri.find((x) => x.id === 'p3'); if (!t) return null;
    const gy = n('turkce') + n('mat'), gk = n('tarih') + n('cografya') + n('vatandaslik') + n('guncel');
    return clamp(t.taban + gy * t.gy + gk * t.gk, P.olcek.min, P.olcek.max);
  }
  if (type.startsWith('ales-') || type.startsWith('dgs-')) {
    const t = (P.puanTurleri || []).find((x) => x.id === SCORE_TYPES[type].tur); if (!t) return null;
    if (type.startsWith('ales-')) {
      const q = (id) => ((P.testler || []).find((x) => x.id === id) || { soru: 50 }).soru;
      return clamp(100 * (t.sayisal * n('sayisal') / q('sayisal') + t.sozel * n('sozel') / q('sozel')), P.olcek.min, P.olcek.max);
    }
    return clamp(P.taban + n('sayisal') * t.sayisal + n('sozel') * t.sozel, P.olcek.min, P.olcek.max);
  }
  if (type === 'yds') return Math.min(P.tam_puan, n('yds') * P.soru_puani);
  return null;
}
