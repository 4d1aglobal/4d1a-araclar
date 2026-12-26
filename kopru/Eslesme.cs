// Sayfa-köprü eşleştirmesi ve ayarlar. Anahtarın kendisi değil SHA-256 özeti kullanıcının kayıt defterinde
// (HKCU\Software\4D1A\TaramaKopru) tutulur.
using System;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Win32;

namespace Kopru
{
    public static class Ayarlar
    {
        public const string Anahtar = @"Software\4D1A\TaramaKopru";

        /// <summary>1 ise http://localhost ve http://127.0.0.1 sayfaları da kabul edilir (yalnızca geliştirme için).</summary>
        public static bool GelistiriciModu
        {
            get
            {
                using (var k = Registry.CurrentUser.OpenSubKey(Anahtar, false))
                    return k != null && Convert.ToInt32(k.GetValue("GelistiriciModu", 0)) == 1;
            }
        }
    }

    public class Eslesme
    {
        private const string Alt = Ayarlar.Anahtar + @"\Eslesmeler";
        private readonly object kilit = new object();

        /// <summary>Kullanıcıya "bu sayfa tarayıcınızı kullanabilsin mi?" diye sorar (arayüz iş parçacığında).</summary>
        public Func<string, bool> Sor;

        /// <summary>Kurulu programın bu oturum için verdiği anahtar; yalnızca programın kendi sayfasında geçer, diske yazılmaz.</summary>
        public string OturumAnahtari;

        public bool Gecerli(string kaynak, string anahtar)
        {
            if (string.IsNullOrEmpty(kaynak) || string.IsNullOrEmpty(anahtar) || anahtar.Length > 128) return false;
            if (OturumAnahtari != null && kaynak == Sunucu.ProgramKaynagi && Esit(Ozet(anahtar), Ozet(OturumAnahtari))) return true;
            string kayitli;
            using (var k = Registry.CurrentUser.OpenSubKey(Alt, false)) kayitli = k == null ? null : k.GetValue(kaynak.ToLowerInvariant()) as string;
            if (kayitli == null) return false;
            return Esit(Ozet(anahtar), kayitli);
        }

        private static bool Esit(string a, string b)
        {
            if (a.Length != b.Length) return false;
            int fark = 0;
            for (int i = 0; i < a.Length; i++) fark |= a[i] ^ b[i];
            return fark == 0;
        }

        /// <summary>Kullanıcı onaylarsa yeni anahtar üretip döndürür; aynı anda tek soru sorulur.</summary>
        public string Iste(string kaynak)
        {
            lock (kilit)
            {
                if (Sor == null || !Sor(kaynak)) return null;
                var b = new byte[32];
                using (var r = RandomNumberGenerator.Create()) r.GetBytes(b);
                var anahtar = Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');
                using (var k = Registry.CurrentUser.CreateSubKey(Alt)) k.SetValue(kaynak.ToLowerInvariant(), Ozet(anahtar));
                return anahtar;
            }
        }

        /// <summary>Bütün eşleşmeleri siler; sayfalar bir sonraki taramada yeniden izin ister.</summary>
        public void Sifirla()
        {
            Registry.CurrentUser.DeleteSubKeyTree(Alt, false);
        }

        private static string Ozet(string s)
        {
            using (var h = SHA256.Create())
            {
                var sb = new StringBuilder();
                foreach (var x in h.ComputeHash(Encoding.UTF8.GetBytes(s))) sb.Append(x.ToString("x2"));
                return sb.ToString();
            }
        }
    }
}
