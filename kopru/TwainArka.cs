// Ana yol: TWAIN, NTwain kitaplığıyla (MIT lisanslı). Köprü 32 bit (x86) derlenir; böylece çoğu belge tarayıcısının
// 32 bit TWAIN sürücüsü görünür. TWAIN kaynak yöneticisi (twain_32.dll / twaindsm.dll) Windows'tan ya da tarayıcının
// kendi sürücü kurulumundan gelir; köprü hiçbir üretici DLL'i taşımaz.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Threading;
using NTwain;
using NTwain.Data;

namespace Kopru
{
    public class TwainArka
    {
        private static readonly object Kilit = new object();

        private static TwainSession Ac()
        {
            var kimlik = TWIdentity.CreateFromAssembly(DataGroups.Image, Assembly.GetExecutingAssembly());
            var oturum = new TwainSession(kimlik);
            var rc = oturum.Open();
            if (rc != ReturnCode.Success) throw new InvalidOperationException("TWAIN altyapısı açılamadı.");
            return oturum;
        }

        private static DataSource Bul(TwainSession oturum, string ad)
        {
            var kaynak = oturum.GetSources().FirstOrDefault(d => d.Name == ad);
            if (kaynak == null) throw new InvalidOperationException("Tarayıcı bulunamadı. Cihazın açık ve bağlı olduğunu kontrol edin.");
            return kaynak;
        }

        public List<Cihaz> Cihazlar()
        {
            lock (Kilit)
            {
                var oturum = Ac();
                try { return oturum.GetSources().Select(d => new Cihaz { Id = "twain:" + d.Name, Ad = d.Name, Yol = "twain" }).ToList(); }
                finally { oturum.Close(); }
            }
        }

        public Yetenek Yetenekler(string ad)
        {
            lock (Kilit)
            {
                var oturum = Ac();
                try
                {
                    var kaynak = Bul(oturum, ad);
                    if (kaynak.Open() != ReturnCode.Success) throw new InvalidOperationException("Tarayıcı açılamadı. Başka bir program kullanıyor olabilir.");
                    try
                    {
                        var c = kaynak.Capabilities;
                        var y = new Yetenek { Besleyici = c.CapFeederEnabled.IsSupported };
                        y.CiftYuz = c.CapDuplexEnabled.IsSupported && (!c.CapDuplex.IsSupported || c.CapDuplex.GetCurrent() != Duplex.None);
                        y.BosAtla = c.ICapAutoDiscardBlankPages.IsSupported;
                        return y;
                    }
                    finally { kaynak.Close(); }
                }
                finally { oturum.Close(); }
            }
        }

        public void Tara(TaramaIsi isi, string ad, TaramaAyari a)
        {
            lock (Kilit)
            {
                var oturum = Ac();
                var bitti = new ManualResetEventSlim(false);
                Exception hata = null;
                EventHandler<DataTransferredEventArgs> veri = (s, e) =>
                {
                    try
                    {
                        if (e.NativeData == IntPtr.Zero) return;
                        using (var akis = e.GetNativeImageStream())
                        {
                            if (akis != null) isi.Ekle(Tarayici.JpegYap(akis));
                        }
                    }
                    catch (Exception ex) { hata = ex; }
                };
                EventHandler<TransferErrorEventArgs> aktarimHatasi = (s, e) =>
                {
                    hata = e.Exception ?? new InvalidOperationException("Tarayıcı aktarım hatası verdi (" + e.ReturnCode + ").");
                };
                EventHandler kapandi = (s, e) => bitti.Set();
                oturum.DataTransferred += veri;
                oturum.TransferError += aktarimHatasi;
                oturum.SourceDisabled += kapandi;
                DataSource kaynak = null;
                try
                {
                    kaynak = Bul(oturum, ad);
                    if (kaynak.Open() != ReturnCode.Success) throw new InvalidOperationException("Tarayıcı açılamadı. Başka bir program kullanıyor olabilir.");
                    var c = kaynak.Capabilities;
                    Dene(() => c.CapXferCount.SetValue(-1));
                    if (c.CapFeederEnabled.IsSupported)
                    {
                        Dene(() => c.CapFeederEnabled.SetValue(BoolType.True));
                        if (c.CapFeederLoaded.IsSupported && c.CapFeederLoaded.GetCurrent() == BoolType.False)
                            throw new InvalidOperationException("Besleyicide kâğıt yok. Kâğıtları besleyiciye yerleştirip tekrar deneyin.");
                    }
                    if (c.CapDuplexEnabled.IsSupported) Dene(() => c.CapDuplexEnabled.SetValue(a.Cift ? BoolType.True : BoolType.False));
                    if (c.ICapPixelType.IsSupported) Dene(() => c.ICapPixelType.SetValue(a.Renkli ? PixelType.RGB : PixelType.Gray));
                    TWFix32 dpi = (float)a.Dpi;
                    if (c.ICapXResolution.IsSupported) Dene(() => c.ICapXResolution.SetValue(dpi));
                    if (c.ICapYResolution.IsSupported) Dene(() => c.ICapYResolution.SetValue(dpi));
                    if (c.ICapAutoDiscardBlankPages.IsSupported) Dene(() => c.ICapAutoDiscardBlankPages.SetValue(a.BosAtla ? BlankPage.Auto : (BlankPage)(-2) /* TWBP_DISABLE */));

                    var rc = kaynak.Enable(SourceEnableMode.NoUI, false, IntPtr.Zero);
                    if (rc != ReturnCode.Success) throw new InvalidOperationException("Tarayıcı taramayı başlatmadı. Cihazın açık olduğunu ve besleyicide kâğıt bulunduğunu kontrol edin.");
                    if (!bitti.Wait(TimeSpan.FromMinutes(30))) throw new InvalidOperationException("Tarama 30 dakikada bitmedi.");
                    if (hata != null)
                    {
                        if (isi.Sayi == 0) throw hata is InvalidOperationException ? hata : new InvalidOperationException("Tarama yapılamadı: " + hata.Message);
                        isi.Hata = "Tarama " + isi.Sayi + ". sayfadan sonra yarıda kaldı: " + hata.Message;
                    }
                    else if (isi.Sayi == 0) throw new InvalidOperationException("Tarayıcı hiç sayfa vermedi. Besleyicide kâğıt olduğunu kontrol edin.");
                }
                finally
                {
                    oturum.DataTransferred -= veri;
                    oturum.TransferError -= aktarimHatasi;
                    oturum.SourceDisabled -= kapandi;
                    try { if (kaynak != null && kaynak.IsOpen) kaynak.Close(); } catch { }
                    try { oturum.Close(); } catch { }
                }
            }
        }

        private static void Dene(Func<ReturnCode> ayar) { try { ayar(); } catch { } }
    }
}
