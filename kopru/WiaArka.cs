// Yedek yol: Windows Image Acquisition (WIA). Windows'ta yerleşiktir; TWAIN sürücüsü olmayan cihazlar için.
// Not: WIA Automation kitaplığında çift yüz tarama çalışmıyor (Microsoft bunu kabul ediyor), bu yüzden bu yolda
// çift yüz sunulmaz; çift yüz için cihazın TWAIN sürücüsü kullanılır.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;

namespace Kopru
{
    public class WiaArka
    {
        private const string FormatJpeg = "{B96B3CAE-0728-11D3-9D7B-0000F81EF32E}";
        private const string FormatBmp = "{B96B3CAB-0728-11D3-9D7B-0000F81EF32E}";
        private const int DocHandlingCaps = 3086, DocHandlingSelect = 3088, Pages = 3096;
        private const int CurIntent = 6146, XRes = 6147, YRes = 6148;
        private const int Feeder = 1;
        private const int PaperEmpty = unchecked((int)0x80210003);
        private const int NoPaper2 = unchecked((int)0x8021000E);

        public List<Cihaz> Cihazlar()
        {
            var sonuc = new List<Cihaz>();
            Sta(() =>
            {
                dynamic dm = Activator.CreateInstance(Type.GetTypeFromProgID("WIA.DeviceManager"));
                foreach (dynamic info in dm.DeviceInfos)
                {
                    if ((int)info.Type != 1) continue; // 1: tarayıcı
                    sonuc.Add(new Cihaz { Id = "wia:" + (string)info.DeviceID, Ad = (PropStr(info.Properties, "Name") ?? "Tarayıcı") + " (WIA)", Yol = "wia" });
                }
            });
            return sonuc;
        }

        public Yetenek Yetenekler(string cihazId)
        {
            var y = new Yetenek();
            Sta(() =>
            {
                dynamic dev = Bagla(cihazId);
                var caps = PropInt(dev.Properties, DocHandlingCaps);
                y.Besleyici = caps.HasValue && (caps.Value & Feeder) != 0;
            });
            return y;
        }

        public void Tara(TaramaIsi isi, string cihazId, TaramaAyari a)
        {
            dynamic dev = Bagla(cihazId);
            bool besleyici = false;
            try
            {
                var caps = PropInt(dev.Properties, DocHandlingCaps);
                if (caps.HasValue && (caps.Value & Feeder) != 0)
                {
                    SetProp(dev.Properties, DocHandlingSelect, Feeder);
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
                try { SetProp(item.Properties, CurIntent, a.Renkli ? 1 : 2); } catch { }
                try { SetProp(item.Properties, XRes, a.Dpi); SetProp(item.Properties, YRes, a.Dpi); } catch { }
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
                isi.Ekle(Tarayici.JpegYap(veri));
                if (!besleyici) break; // camdan tek sayfa
            }
        }

        private static dynamic Bagla(string cihazId)
        {
            dynamic dm = Activator.CreateInstance(Type.GetTypeFromProgID("WIA.DeviceManager"));
            foreach (dynamic d in dm.DeviceInfos)
            {
                if ((int)d.Type == 1 && (string.IsNullOrEmpty(cihazId) || (string)d.DeviceID == cihazId)) return d.Connect();
            }
            throw new InvalidOperationException("Tarayıcı bulunamadı. Cihazın açık ve bağlı olduğunu kontrol edin.");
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
