// Tarama işleri ve iki tarama yolu: önce TWAIN (hızlı belge tarayıcılarının besleyici, çift yüz ve boş sayfa
// atma ayarları çoğunlukla buradadır), yedekte Windows'un yerleşik WIA altyapısı. Üretici SDK'sı ya da DLL'i
// kullanılmaz; kurumun kendi kurduğu sürücü çağrılır. Taranan sayfalar yalnızca bellekte tutulur.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Threading;

namespace Kopru
{
    public class Cihaz { public string Id; public string Ad; public string Yol; }

    /// <summary>Cihazın desteklediği ayarlar; arayüz yalnızca bunları gösterir.</summary>
    public class Yetenek { public bool Besleyici; public bool CiftYuz; public bool BosAtla; }

    public class TaramaAyari
    {
        public int Dpi = 200;
        public bool Renkli;
        public bool Cift;
        public bool BosAtla;
    }

    public class TaramaIsi
    {
        public string Id;
        public volatile string Durum = "taraniyor"; // taraniyor | bitti | hata
        public string Hata;
        public readonly List<byte[]> Sayfalar = new List<byte[]>();
        public DateTime SonErisim = DateTime.UtcNow; // isler kilidi altında okunur ve yazılır
        public bool Silinecek; // sayfa taramadan vazgeçti: bitince bellekten atılır (isler kilidi altında)
        public int Sayi { get { lock (Sayfalar) return Sayfalar.Count; } }
        public void Ekle(byte[] jpeg) { lock (Sayfalar) Sayfalar.Add(jpeg); }
    }

    public class Tarayici
    {
        private readonly TwainArka twain = new TwainArka();
        private readonly WiaArka wia = new WiaArka();
        private readonly Dictionary<string, TaramaIsi> isler = new Dictionary<string, TaramaIsi>();
        private int calisiyor;
        private volatile List<Cihaz> sonListe = new List<Cihaz>();
        private readonly Timer temizlik;

        public Tarayici()
        {
            // sayfa kapanıp görüntüleri almazsa kâğıtlar bellekte kalmasın (KVKK): son istekten 30 dakika sonra silinir
            temizlik = new Timer(_ => Temizle(), null, TimeSpan.FromMinutes(1), TimeSpan.FromMinutes(1));
        }

        private void Temizle()
        {
            lock (isler)
            {
                foreach (var k in isler.Where(x => x.Value.Durum != "taraniyor" && (x.Value.Silinecek || (DateTime.UtcNow - x.Value.SonErisim).TotalMinutes > 30)).Select(x => x.Key).ToList())
                {
                    var i = isler[k]; lock (i.Sayfalar) i.Sayfalar.Clear();
                    isler.Remove(k);
                }
            }
        }

        /// <summary>Bağlı tarayıcılar: önce TWAIN kaynakları, sonra WIA cihazları.</summary>
        public List<Cihaz> Cihazlar()
        {
            // tarama sürerken TWAIN meşguldür; yeni sorgu tarama bitene kadar beklerdi
            return Volatile.Read(ref calisiyor) != 0 ? sonListe : Listele();
        }

        private List<Cihaz> Listele()
        {
            var sonuc = new List<Cihaz>();
            try { sonuc.AddRange(twain.Cihazlar()); } catch { }
            try { sonuc.AddRange(wia.Cihazlar()); } catch { }
            sonListe = sonuc;
            return sonuc;
        }

        public Yetenek Yetenekler(string id)
        {
            string yol, yerel; Ayir(id, out yol, out yerel);
            return yol == "twain" ? twain.Yetenekler(yerel) : wia.Yetenekler(yerel);
        }

        public TaramaIsi Is(string id)
        {
            lock (isler)
            {
                TaramaIsi i;
                if (!isler.TryGetValue(id, out i)) return null;
                i.SonErisim = DateTime.UtcNow; return i;
            }
        }

        /// <summary>Sayfa tüm görüntüleri aldıktan sonra işi bellekten siler.</summary>
        public bool Sil(string id)
        {
            lock (isler)
            {
                TaramaIsi i;
                if (!isler.TryGetValue(id, out i)) return false;
                if (i.Durum == "taraniyor") { i.Silinecek = true; return false; }
                lock (i.Sayfalar) i.Sayfalar.Clear();
                return isler.Remove(id);
            }
        }

        /// <summary>Taramayı arka planda başlatır. Aynı anda tek tarama yapılır.</summary>
        public TaramaIsi Baslat(string cihazId, TaramaAyari ayar)
        {
            if (Interlocked.CompareExchange(ref calisiyor, 1, 0) != 0) throw new InvalidOperationException("Şu anda başka bir tarama sürüyor.");
            var isi = new TaramaIsi { Id = Guid.NewGuid().ToString("N").Substring(0, 12) };
            lock (isler) isler[isi.Id] = isi;
            var t = new Thread(() =>
            {
                try
                {
                    string yol, yerel;
                    if (string.IsNullOrEmpty(cihazId))
                    {
                        var ilk = Listele().FirstOrDefault();
                        if (ilk == null) throw new InvalidOperationException("Tarayıcı bulunamadı. Cihazın açık ve bağlı olduğunu kontrol edin.");
                        cihazId = ilk.Id;
                    }
                    Ayir(cihazId, out yol, out yerel);
                    if (yol == "twain") twain.Tara(isi, yerel, ayar); else wia.Tara(isi, yerel, ayar);
                    if (isi.Durum != "hata") isi.Durum = "bitti";
                }
                catch (Exception ex) { isi.Hata = Anlasilir(ex); isi.Durum = "hata"; }
                finally { Interlocked.Exchange(ref calisiyor, 0); Temizle(); }
            });
            t.SetApartmentState(ApartmentState.STA); t.IsBackground = true; t.Start();
            return isi;
        }

        private static void Ayir(string id, out string yol, out string yerel)
        {
            id = id ?? "";
            int p = id.IndexOf(':');
            yol = p > 0 ? id.Substring(0, p) : "wia";
            yerel = p > 0 ? id.Substring(p + 1) : id;
            if (yol != "twain") yol = "wia";
        }

        /// <summary>Gelen görüntüyü (JPEG, BMP, TIFF) %85 kaliteli JPEG'e çevirir.</summary>
        public static byte[] JpegYap(Stream giris)
        {
            using (var bmp = Image.FromStream(giris))
            using (var cikis = new MemoryStream())
            {
                var codec = ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid);
                var ep = new EncoderParameters(1); ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 85L);
                bmp.Save(cikis, codec, ep);
                return cikis.ToArray();
            }
        }
        public static byte[] JpegYap(byte[] veri) { using (var m = new MemoryStream(veri)) return JpegYap(m); }

        private static string Anlasilir(Exception ex)
        {
            if (ex is InvalidOperationException) return ex.Message;
            var com = ex as System.Runtime.InteropServices.COMException;
            if (com != null)
            {
                switch ((uint)com.HResult)
                {
                    case 0x80210002: return "Kâğıt sıkıştı. Besleyiciyi açıp kâğıdı çıkarın, sonra tekrar deneyin.";
                    case 0x80210006: return "Tarayıcı meşgul. Biraz bekleyip tekrar deneyin.";
                    case 0x80210005: return "Tarayıcı çevrimdışı. Cihazın açık ve bağlı olduğunu kontrol edin.";
                    case 0x80210015: return "Tarayıcı bulunamadı ya da bağlantısı kesildi.";
                    case 0x80210001: return "Tarayıcı genel bir hata verdi. Cihazı kapatıp açın.";
                }
            }
            return "Tarama yapılamadı: " + ex.Message;
        }
    }
}
