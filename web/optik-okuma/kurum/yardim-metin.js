// Kurum paneli yardım konuları ve arama. Saf veri ve işlev; ekran yardim.js'te.
// Alanlar: id, tab (konunun ilgili olduğu sekme), grup ('adim' sıralı adımlar, 'sorun' sık sorunlar), baslik,
// anahtar (kullanıcının yazabileceği başka sözcükler), adim (numaralı) ya da metin (paragraf), not (son satır),
// varsa (yalnızca bu seçici sayfada bulunuyorsa gösterilir).
// **…** panelde aynen yazan düğme, alan ya da bölüm adıdır; tests/optik-yardim.spec.ts bu adların panelde durduğunu denetler.
export const KONULAR = [
  { id: 'ogrenci-listesi', tab: 'ogrenci', grup: 'adim', baslik: 'Öğrenci listesini Excel\'den alın', anahtar: 'excel csv liste yükle aktar öğrenci ekle şube sınıf numara veli telefonu',
    adim: ['Excel dosyanızın ilk satırına No, Ad Soyad ve Sınıf başlıklarını yazın. İsterseniz Veli Telefonu ve Diploma Notu sütunlarını da ekleyin.',
      '**Öğrenciler** sekmesinde **Excel / CSV\'den al** düğmesine basıp dosyayı seçin.',
      'Düğmenin altında kaç öğrencinin eklendiği ve hangi satırların neden atlandığı yazar.'],
    not: 'Öğrenci numarası en çok 6 hanelidir. Aynı dosyayı yeniden alırsanız öğrenciler çoğalmaz, bilgileri güncellenir.' },
  { id: 'sinav-ac', tab: 'sinav', grup: 'adim', baslik: 'Sınavı açın ve cevap anahtarını girin', anahtar: 'yeni sınav oluştur lgs tyt ayt kpss şablon anahtar ders kitapçık net yanlış',
    adim: ['**Sınavlar** sekmesinde **Yeni sınav** düğmesine basın.',
      '**Şablon** kutusundan sınav türünü seçin. Soru sayısı, dersler ve yanlış kuralı kendiliğinden gelir; yayınevinizin kitapçığıyla karşılaştırın.',
      'Sınav adını ve tarihi yazın.',
      'Cevap anahtarını boşluksuz yazın ya da **Anahtarı Excel / CSV\'den al** ile dosyadan alın. A ve B kitapçığı varsa **Kitapçık türü kullanılacak** kutusunu işaretleyip her kitapçığın anahtarını girin.',
      '**Kaydet** düğmesine basın.'],
    not: 'Anahtar henüz elinizde yoksa sınavı yine de kaydedip formları basabilirsiniz. Anahtarı sonra girdiğinizde sonuçlar kendiliğinden hesaplanır.' },
  { id: 'form-bas', tab: 'sinav', grup: 'adim', baslik: 'Cevap kâğıtlarını basın', anahtar: 'optik form yazdır çıktı kişiye özel karekod boş form fotokopi a4 kalem',
    adim: ['Kaydettiğiniz sınavı **Düzenle** ile açın ve **Cevap kâğıdı** bölümüne inin.',
      'Her öğrenciye adı basılı form için **Kişiye özel formları indir** düğmesine basın. Öğrenci numara kodlamaz; kâğıt karekodla tanınır.',
      'Tek tip form isterseniz **Boş form PDF** ile indirip fotokopiyle çoğaltın.',
      'Düz A4 kâğıda basın. Dört köşedeki siyah karelerin kesilmediğine bakın.'],
    not: 'Öğrenciler HB ya da 2B kurşun kalemle yuvarlağın içini tam doldurmalı, sildiği işareti iyice silmelidir.' },
  { id: 'kagit-okut', tab: 'okuma', grup: 'adim', baslik: 'Kâğıtları tarayıp okutun', anahtar: 'tara tarayıcı scanner pdf klasör izle kamera telefon dpi adf köprü yükle',
    adim: ['Kâğıtları besleyicili tarayıcı ya da fotokopi makinesiyle 200 dpi ve gri tonlamalı tarayın. Siyah-beyaz ayarı soluk kalem izini silebilir.',
      '**Okuma** sekmesinde **Okunacak sınav** kutusundan doğru sınavı seçin.',
      'Taranan PDF\'i ya da resimleri kesik çizgili kutuya bırakın.',
      'Dosya taşımak istemiyorsanız **Tarama klasörünü izle** düğmesine basıp tarayıcının kaydettiği klasörü seçin. Yeni kâğıtlar kendiliğinden okunur.'],
    not: 'Birkaç kâğıt için **Kamerayla oku** da kullanılabilir. Kâğıtlar bu bilgisayarda okunur, hiçbir yere gönderilmez.' },
  { id: 'supheli-kontrol', tab: 'okuma', grup: 'adim', baslik: 'Şüpheli kâğıtları karara bağlayın', anahtar: 'kontrol kuyruğu soluk işaret çift işaret silinti eşleşmedi klavye düzelt',
    adim: ['Okuma bitince tablonun üstünde şüphelilerin sayısını gösteren düğme çıkar; ona basın.',
      'Ekrana gelen satıra bakın ve doğru şıkkın harfine basın. 0 boş, X geçersiz, Enter okunduğu gibi demektir.',
      'Öğrencisi bulunamayan kâğıtta adı ya da numarayı yazın, listeden seçip Enter\'a basın.',
      'Yanlış bastıysanız sol ok son kararı geri alır.'],
    not: 'Bu adım bitmeden karne hazırlamayın: yanlış okunmuş bir işaret veliye gidebilir.' },
  { id: 'sonuc-bak', tab: 'sonuc', grup: 'adim', baslik: 'Sonuçları kontrol edin', anahtar: 'net puan sıralama sıra şube excel indir girmeyen döküm uyarı',
    adim: ['**Sonuçlar ve karne** sekmesinde sınavı seçin.',
      'Sarı bir uyarı kutusu varsa önce onu okuyun: eksik anahtarı, kontrol bekleyen ve öğrencisi bilinmeyen kâğıtları söyler.',
      'Tablonun altındaki **Sınava girmeyenler** listesine bakın. Sınava giren bir öğrenci oradaysa kâğıdı başka numaraya yazılmış olabilir.',
      'Yanlış öğrenciye yazılmış sonucu satırındaki **Düzelt** ile taşıyın. Soru soru bakmak için **Döküm**\'ü açın.',
      'Listeyi **Excel indir** ile alın.'] },
  { id: 'karne-bas', tab: 'sonuc', grup: 'adim', baslik: 'Karneleri basın', anahtar: 'karne pdf yazdır logo kurum adı öğrenci cevapları',
    adim: ['İlk kez basıyorsanız **Kurum ve yedek** sekmesinde kurum adınızı ve logonuzu kaydedin.',
      '**Sonuçlar ve karne** sekmesinde sınavı ve isterseniz şubeyi seçin.',
      '**Karneleri indir (PDF)** düğmesine basın. Seçtiğiniz şubenin bütün karneleri tek dosyada iner.',
      'Tek öğrenci için satırındaki **Karne** bağlantısını kullanın.'],
    not: 'Panel "kontrol bekliyor" diye uyarırsa önce o kâğıtları tamamlayın.' },
  { id: 'veliye-gonder', tab: 'sonuc', grup: 'adim', baslik: 'Karneyi veliye gönderin', anahtar: 'veli bağlantısı link whatsapp sms mesaj toplu telefon paylaş yolla',
    adim: ['Öğrenci listesinde veli telefonlarının kayıtlı olduğuna bakın.',
      '**Sonuçlar ve karne** sekmesinde **Veli bağlantıları** düğmesine basın.',
      'Tek veli için **WhatsApp ile gönder**\'e basın. Bağlantı kopyalanır ve sohbet açılır; mesajı siz yapıştırıp gönderirsiniz.',
      'Toplu gönderim için **SMS listesi (Excel)** dosyasını indirip SMS firmanızın paneline yükleyin.'],
    not: 'Bağlantı 180 gün geçerlidir ve açan herkes sonucu görür; yalnızca öğrencinin velisine iletin. SMS firması mesajdaki bağlantıyı, yani sonucu görebilir.' },
  { id: 'yedek-al', tab: 'kurum', grup: 'adim', baslik: 'Yedek alın', anahtar: 'yedekle kaydet kaybolur bilgisayar değiştir taşı geri yükle parola',
    adim: ['**Kurum ve yedek** sekmesinde **Yedeği indir** düğmesine basın.',
      'İsterseniz yedeğe parola koyun. Parolayı unutursanız yedek açılamaz.',
      'Dosyayı bu bilgisayarın dışında güvenli bir yerde de saklayın.'],
    not: 'Bunu her hafta ve her büyük sınavdan sonra yapın. Başka bilgisayara geçerken orada **Yedekten geri yükle** ile aynı dosyayı seçin. Kâğıt görüntüleri yedeğe girmez.' },

  { id: 'kose-bulunamadi', tab: 'okuma', grup: 'sorun', baslik: '"Köşe işaretleri bulunamadı" ya da kâğıt okunmuyor', anahtar: 'okunamadı okumuyor hata köşe yön eğik kesik form tanınamadı kare',
    adim: ['Taramada kâğıdın dört köşesindeki siyah kareler görünmeli. Kesikse tarama alanını A4 yapıp yeniden tarayın.',
      'Kâğıt bu panelden basılan form değilse, sınavın ayarlarında **Cevap kâğıdı formu** kutusundan doğru formu seçin.',
      'Çok açık ya da siyah-beyaz tarama varsa 200 dpi ve gri tonlamalı yeniden tarayın.',
      'Kıvrılmış ya da yırtık köşeli kâğıdı düzeltip tek başına tarayın.'] },
  { id: 'cok-supheli', tab: 'okuma', grup: 'sorun', baslik: 'Çok fazla şüpheli işaret çıkıyor', anahtar: 'soluk kontrol çok fazla silinti kurşun kalem açık tarama zayıf parlaklık',
    metin: ['Çoğunlukla nedeni soluk kalem, iyi silinmemiş işaret ya da çok açık taramadır. 200 dpi, gri tonlama ve normal parlaklıkla yeniden tarayın; siyah-beyaz ayarını kullanmayın.',
      'Tarayıcının camında toz ya da çizgi varsa aynı sütunda hep aynı şüphe çıkar; camı silin.',
      'Kendi kaleminiz ve tarayıcınızla okumanın ne kadar doğru olduğunu ölçmek için **Kurum ve yedek** sekmesindeki **doğruluk testi kitini** kullanın.'] },
  { id: 'numara-okunmadi', tab: 'okuma', grup: 'sorun', baslik: 'Kâğıt öğrenciyle eşleşmiyor', anahtar: 'numara okunamadı listede yok eşleşmedi öğrenci belirsiz yanlış numara kodlamış soru işareti',
    metin: ['Öğrenci numarasını eksik ya da yanlış kodlamış olabilir veya öğrenci listenizde yoktur. Kâğıt kaybolmaz; şüpheliler arasında bekler.',
      'Şüphelileri açtığınızda kâğıttaki ad görünür. Öğrencinin adını yazıp Enter\'a basın. Sayfayı kapattıysanız aynı işi Sonuçlar sekmesinde satırdaki **Düzelt** ile yapın.',
      'Bir daha yaşamamak için kişiye özel form basın: numara karekoddan okunur.'] },
  { id: 'numara-cakisma', tab: 'okuma', grup: 'sorun', baslik: '"Numara çakışması" ne demek?', anahtar: 'aynı numara iki kâğıt kaydedilmedi çakıştı üzerine yazma tekrar tarama',
    metin: ['İki farklı kâğıtta aynı öğrenci numarası var. Panel birinin sonucunu silmemek için ikinci kâğıdı kaydetmez, size sorar.',
      'Şüphelileri açın, kâğıttaki ada bakıp doğru öğrenciyi seçin. Aynı kâğıdı ikinci kez taradıysanız çoğunlukla soru çıkmaz, kayıt güncellenir.'] },
  { id: 'yanlis-sinav', tab: 'okuma', grup: 'sorun', baslik: 'Kâğıtları yanlış sınava okuttum', anahtar: 'başka sınav için basılmış soru sayısı farklı yanlış sınav seçtim sil',
    metin: ['Panel, formun başka bir sınav için basıldığını ya da soru sayısının tutmadığını kâğıdın satırında yazar.',
      '**Sonuçlar ve karne** sekmesinde o sınava yanlışlıkla yazılan sonuçları satırlarındaki **Sil** ile kaldırın. Sonra doğru sınavı seçip aynı dosyayı yeniden bırakın.'] },
  { id: 'kopru-yok', tab: 'okuma', grup: 'sorun', baslik: '"Tarayıcıdan tara" çalışmıyor', anahtar: 'köprü bulunamadı tarayıcı görünmüyor cihaz twain wia scanner izin eşleştirme',
    adim: ['Bu düğme, tarama cihazını çalıştıran küçük bir program olan tarama köprüsünü kullanır. Köprünün açık olduğuna bakın; durumu **Kurum ve yedek** sekmesinde yazar.',
      'Tarayıcı programı yerel ağ izni sorarsa izin verin. Köprünün eşleştirme penceresinde Evet deyin.',
      'Cihaz listede yoksa açık ve bağlı olduğunu, sürücüsünün kurulu olduğunu kontrol edin.',
      'Yine olmuyorsa cihazı bir klasöre kaydedecek biçimde ayarlayın ve **Tarama klasörünü izle**\'yi kullanın.'] },
  { id: 'klasor-izle', tab: 'okuma', grup: 'sorun', baslik: '"Tarama klasörünü izle" düğmesi görünmüyor', anahtar: 'klasör izleme yok firefox safari chrome edge erişim kesildi',
    metin: ['Klasör izleme bilgisayardaki Chrome ve Edge\'de çalışır; Firefox, Safari ve telefonda düğme çıkmaz. O durumda taranan dosyaları kutuya bırakın.',
      'İzleme sayfa kapanınca durur. Klasörde önceden duran dosyalar atlanır, yalnızca yeni gelenler okunur; eskileri kutuya kendiniz bırakın.'] },
  { id: 'kamera', tab: 'okuma', grup: 'sorun', baslik: 'Kamera açılmıyor ya da çekmiyor', anahtar: 'telefon kamera izni fener bulanık gölge çekim',
    metin: ['Tarayıcınız sorduğunda kamera izni verin. İzni daha önce reddettiyseniz adres çubuğundaki simgeden açın.',
      'Kâğıdı düz ve koyu bir zemine koyun, tepeden tutun; dört köşe de görünmeli. Gölge düşüyorsa ışığı karşınıza değil arkanıza alın ya da **Feneri aç**\'a basın. Kendiliğinden çekmezse **Şimdi çek**\'i kullanın.'] },
  { id: 'net-yok', tab: 'sonuc', grup: 'sorun', baslik: 'Net ya da puan görünmüyor', anahtar: 'sıfır boş hesaplanmadı puanlanmadı anahtar eksik kitapçık türü okunamadı puan yok',
    metin: ['Önce cevap anahtarına bakın: Sınavlar sekmesinde sınavı açın, anahtarın altında kaç sorunun girildiği yazar. Eksik sorular puanlanmaz.',
      'Kitapçıklı sınavda türü okunamayan kâğıt puanlanmaz. Satırındaki **Düzelt** ile kitapçığı seçin.',
      'Netler var ama puan yoksa sınavda **Puan türü** seçili değildir. KPSS, ALES ve DGS\'de yalnızca net gösterilir. Gösterilen puanlar tahminidir, resmî puan değildir.'] },
  { id: 'herkes-dusuk', tab: 'sonuc', grup: 'sorun', baslik: 'Herkesin neti beklenenden çok düşük', anahtar: 'yanlış anahtar kaymış kitapçık a b karışmış netler düşük hatalı sonuç',
    metin: ['Bir harf eksik ya da fazla yazılınca anahtar kayar. **Analiz** sekmesindeki **Soru analizi** tablosunda bir yanlış şıkkın doğrudan çok seçildiği sorulara bakın; art arda çok sayıda soru varsa anahtar kaymıştır.',
      'A ve B anahtarlarının yer değiştirmediğini, ders aralıklarının kitapçıkla aynı olduğunu kontrol edin. Düzeltip kaydettiğinizde bütün kâğıtlar yeniden puanlanır; yeniden taramanız gerekmez.'] },
  { id: 'anahtar-degisti', tab: 'sinav', grup: 'sorun', baslik: 'Cevap anahtarı değişti ya da soru iptal edildi', anahtar: 'iptal soru yanlış anahtar düzeltme iki doğru cevap itiraz yeniden hesapla',
    metin: ['Sınavı **Düzenle** ile açın. Anahtarı düzeltin ya da soru numarasını **İptal edilen sorular** kutusuna yazın, sonra **Kaydet**\'e basın. Kâğıtları yeniden okutmanız gerekmez.',
      'Neti ya da sırası değişen öğrenciler **Sonuçlar ve karne** sekmesinde eski ve yeni değerleriyle listelenir. Karne gönderdiyseniz yenisini bu öğrencilere iletin.'] },
  { id: 'itiraz', tab: 'sonuc', grup: 'sorun', baslik: 'Öğrenci sonucuna itiraz ediyor', anahtar: 'itiraz kâğıt görüntüsü göster doğru yapmıştım döküm sakla',
    metin: ['Öğrencinin satırındaki **Döküm** her soruda işaretini, doğru cevabı ve sonucu gösterir.',
      'Okurken **Kâğıt görüntüsünü itiraz için bu bilgisayarda sakla** açıksa kâğıdın resmi de yanında çıkar. Görüntüler 180 gün sonra kendiliğinden silinir.'] },
  { id: 'liste-hata', tab: 'ogrenci', grup: 'sorun', baslik: 'Excel listesi alınmıyor ya da satırlar atlanıyor', anahtar: 'excel hata başlık sütun bulunamadı satır atlandı türkçe karakter bozuk tc kimlik',
    metin: ['Başlık satırında No ve Ad Soyad sütunları bulunmalı. Atlanan satırların nedeni düğmenin altında yazar.',
      'En sık neden numaradır: yalnızca rakamlardan oluşmalı ve en çok 6 hane olmalıdır. TC kimlik numarası kullanmayın; hem sığmaz hem de gereksiz kişisel veridir.'] },
  { id: 'baska-form', tab: 'form', grup: 'sorun', baslik: 'Yayınevinin ya da kendi formumuzu okutmak istiyorum', anahtar: 'yayınevi optik form şablon tanıt başka form kendi formumuz',
    adim: ['**Formlar** sekmesinde **Boş formun taramasını yükle** düğmesine basın.',
      'Ekrandaki yönlendirmeyle hizalama işaretlerini, cevap alanlarını ve öğrenci numarasını işaretleyin.',
      '**Doldurulmuş bir kâğıtla dene** ile okumayı sınayın ve **Şablonu kaydet** düğmesine basın.',
      'Sınavı açarken **Cevap kâğıdı formu** kutusundan bu formu seçin.'] },
  { id: 'cihaz-dosyasi', tab: 'aktar', grup: 'sorun', baslik: 'Optik okuyucunun TXT ya da DAT dosyası var', anahtar: 'txt dat fmt optik cihaz içe aktar otomasyon dışa aktar sabit sütun',
    metin: ['Cihazın dosyasını **İçe aktar** sekmesinde seçin. Alanların yerini yazın ya da **Dosyadan tahmin et** ile buldurun, önizlemeyi kontrol edip aktarın.',
      'Tersi için, yani sonucu otomasyon programınıza vermek için **Sonuçlar ve karne** sekmesindeki **TXT / DAT (otomasyona)** düğmesini kullanın.'] },
  { id: 'veri-kayip', tab: 'kurum', grup: 'sorun', baslik: 'Öğrenciler ve sınavlar kayboldu', anahtar: 'veriler silindi boş panel kayıp başka bilgisayar başka tarayıcı geçmiş temizle gizli pencere',
    metin: ['Kayıtlar yalnızca girildikleri bilgisayarda ve tarayıcıda durur. Önce her zamanki bilgisayarı ve tarayıcıyı (Chrome, Edge) kullandığınıza, gizli pencerede olmadığınıza bakın.',
      'Tarayıcının geçmişi "site verileri" ile birlikte silindiyse kayıtlar da silinmiştir. Son yedeğinizi **Kurum ve yedek** sekmesinde **Yedekten geri yükle** ile açın.',
      'Yeniden olmaması için **Kalıcı depolama iste** düğmesine basın ve düzenli yedek alın.'] },
  { id: 'gizlilik', tab: 'kurum', grup: 'sorun', baslik: 'Öğrenci bilgileri bir yere gidiyor mu?', anahtar: 'kvkk gizlilik güvenlik sunucu kişisel veri sil internet',
    metin: ['Hayır. Kâğıtlar bu bilgisayarda okunur; öğrenci listesi ve sonuçlar bu tarayıcıda saklanır. Bilgi ancak siz karne, bağlantı ya da dosya gönderdiğinizde dışarı çıkar.',
      'Ortak kullanılan bilgisayarda kendi kullanıcı hesabınızla çalışın. Bilgisayarı devrederken önce yedek alın, sonra **Kurum ve yedek** sekmesindeki **Bütün verileri sil** bölümünü kullanın.'] },
  { id: 'lisans', tab: 'kurum', grup: 'sorun', varsa: '#ku-lic-form', baslik: 'Ücretsiz deneme bitti, ne yapmalıyım?', anahtar: 'lisans kodu ücret fiyat satın al deneme 100 kâğıt sınır aktivasyon',
    metin: ['İlk 100 kâğıt ücretsizdir. Sonrasında yeni kâğıt okutmak için kurum lisansı gerekir. Kayıtlı öğrencileriniz ve sonuçlarınız silinmez; görmeye ve indirmeye devam edersiniz. Daha önce okuttuğunuz kâğıdı yeniden okutmak da hak istemez.',
      'Lisans kodunuzu **Kurum ve yedek** sekmesindeki Lisans bölümüne yazın. Kodunuz yoksa aşağıdaki iletişim bağlantılarından bize yazın.'] },
];

const HARF = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
/** Küçük harfe çevirir, Türkçe harfleri ve noktalamayı sadeleştirir: "Köşe İşaretleri" ve "kose isaretleri" aynı bulunur. */
export const duz = (s) => String(s || '').toLocaleLowerCase('tr-TR').replace(/[çğıöşüâîû]/g, (c) => HARF[c]).replace(/[^a-z0-9]+/g, ' ').trim();
const GEREKSIZ = new Set('bir bu su o ve ya da de ile icin mi mu ne nasil neden niye nerede nereden hangi kac var ben biz cok daha gibi olarak yapilir yaparim istiyorum'.split(' '));
const govde = (k) => [...(k.adim || []), ...(k.metin || []), k.not || ''].join(' ');
const dizin = KONULAR.map((k) => ({ k, b: ` ${duz(k.baslik)}`, a: ` ${duz(k.anahtar)}`, g: ` ${duz(govde(k))}` }));

/** Sözcüğün bir konudaki puanı. Ek almış sözcük ("karneyi", "okunmuyor") sondan en çok dört harf kısaltılarak da aranır. */
function puan(d, w) {
  for (let n = w.length, ceza = 1; n >= Math.min(w.length, 4) && w.length - n <= 4; n--, ceza *= 0.7) {
    const p = ` ${w.slice(0, n)}`, x = (d.b.includes(p) ? 6 : 0) + (d.a.includes(p) ? 4 : 0) + (d.g.includes(p) ? 1 : 0);
    if (x) return x * ceza;
  }
  return 0;
}
/** Aramaya uyan konular, en uygunu başta. Bütün sözcüklere uyan yoksa herhangi birine uyanlar döner; boş aramada null. */
export function ara(sorgu) {
  const hepsi = duz(sorgu).split(' ').filter(Boolean), soz = hepsi.filter((w) => !GEREKSIZ.has(w)), ws = soz.length ? soz : hepsi;
  if (!ws.length) return null;
  const list = dizin.map((d, i) => { const p = ws.map((w) => puan(d, w)); return { k: d.k, i, n: p.filter(Boolean).length, t: p.reduce((a, b) => a + b, 0) }; }).filter((x) => x.n);
  const tam = list.filter((x) => x.n === ws.length);
  return (tam.length ? tam : list).sort((a, b) => b.n - a.n || b.t - a.t || a.i - b.i).slice(0, 8).map((x) => x.k);
}
