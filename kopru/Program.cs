// 4D1A Tarama Köprüsü: sistem tepsisinde çalışır, 127.0.0.1:47115 adresinde küçük bir HTTP sunucusu açar.
// Yalnızca araclar.4d1a.com sayfalarından ve kullanıcının bir kez onayladığı (eşleştirdiği) sayfalardan gelen isteklere yanıt verir.
// İnternete bağlanmaz; taranan sayfalar yalnızca bellekte tutulur ve sayfa aldıktan sonra silinir.
using System;
using System.Drawing;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace Kopru
{
    internal static class Program
    {
        public const int Port = 47115;
        public const string Surum = "1.1.0";
        private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string RunName = "4D1A Tarama Kopru";

        [STAThread]
        private static void Main()
        {
            bool yeni;
            using (var tek = new Mutex(true, "4D1A.TaramaKopru.Tek", out yeni))
            {
                if (!yeni) { MessageBox.Show("4D1A Tarama Köprüsü zaten çalışıyor (saatin yanındaki simge).", "4D1A Tarama Köprüsü"); return; }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);

                var tarayici = new Tarayici();
                // Eşleştirme sorusu arayüz iş parçacığında, en üstte açılan bir pencereyle sorulur.
                var ui = new Form { ShowInTaskbar = false, TopMost = true, Width = 0, Height = 0, FormBorderStyle = FormBorderStyle.None, StartPosition = FormStartPosition.CenterScreen };
                ui.CreateControl(); var _h = ui.Handle;
                var eslesme = new Eslesme();
                eslesme.Sor = kaynak => (bool)ui.Invoke(new Func<bool>(() =>
                    MessageBox.Show(ui, kaynak + " adresindeki sayfa bu bilgisayardaki tarayıcıyı kullanmak istiyor.\n\nBu isteği siz başlattıysanız İzin ver (Evet) deyin. Taranan sayfalar yalnızca bu sayfaya, bilgisayarın içinden verilir.",
                        "4D1A Tarama Köprüsü · Eşleştirme", MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) == DialogResult.Yes));
                var sunucu = new Sunucu(Port, tarayici, eslesme);
                try { sunucu.Baslat(); }
                catch (Exception ex)
                {
                    MessageBox.Show("Köprü " + Port + " numaralı yerel bağlantı noktasını açamadı. Başka bir program kullanıyor olabilir.\n\n" + ex.Message, "4D1A Tarama Köprüsü", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return;
                }

                var menu = new ContextMenuStrip();
                var durum = new ToolStripMenuItem("Çalışıyor · 127.0.0.1:" + Port) { Enabled = false };
                var cihazlar = new ToolStripMenuItem("Bağlı tarayıcıları göster");
                cihazlar.Click += (s, e) =>
                {
                    var list = tarayici.Cihazlar();
                    var metin = list.Count == 0 ? "Bağlı tarayıcı bulunamadı. Cihazın açık ve bilgisayara bağlı olduğunu, sürücüsünün kurulu olduğunu kontrol edin." : string.Join("\n", list.ConvertAll(c => "• " + c.Ad + (c.Yol == "twain" ? " (TWAIN)" : "")));
                    MessageBox.Show(metin, "Bağlı tarayıcılar");
                };
                var ac = new ToolStripMenuItem("Optik okuma kurum panelini aç");
                ac.Click += (s, e) => System.Diagnostics.Process.Start("https://araclar.4d1a.com/optik-okuma/kurum/");
                var baslangic = new ToolStripMenuItem("Windows açılışında başlat") { Checked = AcilistaMi(), CheckOnClick = true };
                baslangic.CheckedChanged += (s, e) => AcilistaAyarla(baslangic.Checked);
                var sifirla = new ToolStripMenuItem("Sayfa eşleşmelerini sıfırla");
                sifirla.Click += (s, e) => { eslesme.Sifirla(); MessageBox.Show("Eşleşmeler silindi. Sayfa bir sonraki taramada yeniden izin isteyecek.", "4D1A Tarama Köprüsü"); };
                var cik = new ToolStripMenuItem("Kapat");
                menu.Items.AddRange(new ToolStripItem[] { durum, new ToolStripSeparator(), cihazlar, ac, baslangic, sifirla, new ToolStripSeparator(), cik });

                var simge = new NotifyIcon { Icon = SystemIcons.Application, Text = "4D1A Tarama Köprüsü", ContextMenuStrip = menu, Visible = true };
                simge.DoubleClick += (s, e) => System.Diagnostics.Process.Start("https://araclar.4d1a.com/optik-okuma/kurum/");
                cik.Click += (s, e) => { simge.Visible = false; sunucu.Durdur(); Application.Exit(); };
                simge.ShowBalloonTip(4000, "4D1A Tarama Köprüsü", "Köprü çalışıyor. Kurum panelindeki \"Tarayıcıdan tara\" düğmesi cihazınızı çalıştırır.", ToolTipIcon.Info);

                Application.Run();
                simge.Dispose(); ui.Dispose();
            }
        }

        private static bool AcilistaMi()
        {
            using (var k = Registry.CurrentUser.OpenSubKey(RunKey, false)) return k != null && k.GetValue(RunName) != null;
        }
        private static void AcilistaAyarla(bool ac)
        {
            using (var k = Registry.CurrentUser.OpenSubKey(RunKey, true))
            {
                if (k == null) return;
                if (ac) k.SetValue(RunName, "\"" + Application.ExecutablePath + "\""); else k.DeleteValue(RunName, false);
            }
        }
    }
}
