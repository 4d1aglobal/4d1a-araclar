// Windows Image Acquisition (WIA) ile tarama. WIA Windows'ta yerleşiktir; ek sürücü kütüphanesi gerekmez.
// Besleyicideki (ADF) kâğıtlar bitene kadar taranır; besleyici yoksa camdan tek sayfa alınır.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;

namespace Kopru
{
    public class Cihaz { public string Id; public string Ad; }

    public class TaramaIsi
    {
        public string Id;
        public volatile string Durum = "taraniyor"; // taraniyor | bitti | hata
        public string Hata;
        public readonly List<byte[]> Sayfalar = new List<byte[]>();
        public DateTime Baslangic = DateTime.UtcNow;
        public int Sayi { get { lock (Sayfalar) return Sayfalar.Count; } }
    }

    public class Tarayici
    {
        private const string FormatJpeg = "{B96B3CAE-0728-11D3-9D7B-0000F81EF32E}";
        private const string FormatBmp = "{B96B3CAB-0728-11D3-9D7B-0000F81EF32E}";
        private const int DocHandlingSelect = 3088, DocHandlingStatus = 3087, Pages = 3096;
        private const int CurIntent = 6146, XRes = 6147, YRes = 6148;
        private const int Feeder = 1, Flatbed = 2, Duplex = 4;
        private const int PaperEmpty = unchecked((int)0x80210003);
        private const int NoPaper2 = unchecked((int)0x8021000E);

        private readonly Dictionary<string, TaramaIsi> isler = new Dictionary<string, TaramaIsi>();
        private int calisiyor;

        /// <summary>Bağlı tarayıcılar. WIA çağrıları STA iş parçacığında yapılır.</summary>
        public List<Cihaz> Cihazlar()
        {
            var sonuc = new List<Cihaz>();
            Sta(() =>
            {
                dynamic dm = Activator.CreateInstance(Type.GetTypeFromProgID("WIA.DeviceManager"));
                foreach (dynamic info in dm.DeviceInfos)
                {
                    if ((int)info.Type != 1) continue; // 1: tarayıcı
                    sonuc.Add(new Cihaz { Id = (string)info.DeviceID, Ad = PropStr(info.Properties, "Name") ?? "Tarayıcı" });
                }
            });
            return sonuc;
        }

        public TaramaIsi Is(string id)
        {
            lock (isler)
            {
                foreach (var k in isler.Where(x => (DateTime.UtcNow - x.Value.Baslangic).TotalMinutes > 30).Select(x => x.Key).ToList()) isler.Remove(k);
                TaramaIsi i; return isler.TryGetValue(id, out i) ? i : null;
            }
        }

        /// <summary>Taramayı arka planda başlatır. Aynı anda tek tarama yapılır.</summary>
        public TaramaIsi Baslat(string cihazId, int dpi, bool renkli, bool cift)
        {
            if (Interlocked.CompareExchange(ref calisiyor, 1, 0) != 0) throw new InvalidOperationException("Şu anda başka bir tarama sürüyor.");
            var isi = new TaramaIsi { Id = Guid.NewGuid().ToString("N").Substring(0, 12) };
            lock (isler) isler[isi.Id] = isi;
            var t = new Thread(() =>
            {
                try { Tara(isi, cihazId, dpi, renkli, cift); if (isi.Durum != "hata") isi.Durum = "bitti"; }
                catch (Exception ex) { isi.Hata = Anlasilir(ex); isi.Durum = "hata"; }
                finally { Interlocked.Exchange(ref calisiyor, 0); }
            });
            t.SetApartmentState(ApartmentState.STA); t.IsBackground = true; t.Start();
            return isi;
        }

        private void Tara(TaramaIsi isi, string cihazId, int dpi, bool renkli, bool cift)
        {
            dynamic dm = Activator.CreateInstance(Type.GetTypeFromProgID("WIA.DeviceManager"));
            dynamic info = null;
            foreach (dynamic d in dm.DeviceInfos) { if ((int)d.Type == 1 && (cihazId == null || (string)d.DeviceID == cihazId)) { info = d; break; } }
            if (info == null) throw new InvalidOperationException("Tarayıcı bulunamadı. Cihazın açık ve bağlı olduğunu kontrol edin.");
            dynamic dev = info.Connect();
            bool besleyici = false;
            try
            {
                var secim = PropInt(dev.Properties, DocHandlingSelect);
                if (secim.HasValue)
                {
                    SetProp(dev.Properties, DocHandlingSelect, cift ? (Feeder | Duplex) : Feeder);
                    SetProp(dev.Properties, Pages, 1);
                    besleyici = true;
                }
            }
            catch { besleyici = false; }

            for (int sayfa = 0; sayfa < 1000; sayfa++)
            {
                dynamic item = null;
                foreach (dynamic it in dev.Items) { item = it; break; }
                if (item == null) throw new InvalidOperationException("Tarayıcı görüntü öğesi vermedi.");
                try { SetProp(item.Properties, CurIntent, renkli ? 1 : 2); } catch { }
                try { SetProp(item.Properties, XRes, dpi); SetProp(item.Properties, YRes, dpi); } catch { }
                dynamic img;
                try
                {
                    try { img = item.Transfer(FormatJpeg); }
                    catch (COMException ex) when (ex.HResult != PaperEmpty && ex.HResult != NoPaper2) { img = item.Transfer(FormatBmp); }
                }
                catch (COMException ex) when (ex.HResult == PaperEmpty || ex.HResult == NoPaper2)
                {
                    if (sayfa == 0) throw new InvalidOperationException("Besleyicide kâğıt yok. Kâğıtları besleyiciye yerleştirip tekrar deneyin.");
                    break; // besleyici boşaldı: tarama bitti
                }
                byte[] veri = (byte[])img.FileData.BinaryData;
                var jpeg = JpegYap(veri);
                lock (isi.Sayfalar) isi.Sayfalar.Add(jpeg);
                if (!besleyici) break; // camdan tek sayfa
            }
        }

        /// <summary>Gelen görüntüyü (JPEG ya da BMP) %85 kaliteli JPEG'e çevirir.</summary>
        private static byte[] JpegYap(byte[] veri)
        {
            using (var giris = new MemoryStream(veri))
            using (var bmp = Image.FromStream(giris))
            using (var cikis = new MemoryStream())
            {
                var codec = ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid);
                var ep = new EncoderParameters(1); ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 85L);
                bmp.Save(cikis, codec, ep);
                return cikis.ToArray();
            }
        }

        private static string Anlasilir(Exception ex)
        {
            if (ex is InvalidOperationException) return ex.Message;
            var com = ex as COMException;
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

        private static void Sta(Action a)
        {
            Exception hata = null;
            var t = new Thread(() => { try { a(); } catch (Exception ex) { hata = ex; } });
            t.SetApartmentState(ApartmentState.STA); t.Start(); t.Join();
            if (hata != null) throw hata;
        }
        private static string PropStr(dynamic props, string ad)
        {
            foreach (dynamic p in props) { if ((string)p.Name == ad) return Convert.ToString(p.Value); }
            return null;
        }
        private static int? PropInt(dynamic props, int id)
        {
            foreach (dynamic p in props) { if ((int)p.PropertyID == id) return Convert.ToInt32(p.Value); }
            return null;
        }
        private static void SetProp(dynamic props, int id, object deger)
        {
            foreach (dynamic p in props) { if ((int)p.PropertyID == id) { p.Value = deger; return; } }
        }
    }
}
