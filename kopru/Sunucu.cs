// Yalnızca 127.0.0.1'de dinleyen küçük HTTP sunucusu. Üç katmanlı koruma:
//  1) Host başlığı yalnızca 127.0.0.1:47115 / localhost:47115 olabilir (DNS rebinding koruması).
//  2) Origin yalnızca https://araclar.4d1a.com ve kurulu programın sayfası app://optik (geliştirici modunda ayrıca localhost).
//  3) Eşleştirme: bir sayfa ilk kez bağlandığında köprü kullanıcıya sorar; izin verilirse o sayfaya bir anahtar
//     verilir ve sonraki her istek X-Kopru-Anahtar başlığıyla gelir.
//   GET    /durum            → {"surum":"…","eslesik":true,"cihazlar":[{"id":"…","ad":"…","yol":"twain|wia"}]}
//   POST   /eslestir         → {"anahtar":"…"} (kullanıcı onaylarsa)
//   POST   /yetenek          {"cihaz":"…"} → {"besleyici":true,"cift":true,"bos":true}
//   POST   /tara             {"cihaz":"…","dpi":200,"renk":"gri","cift":false,"bos":true} → {"is":"…"}
//   GET    /is/{id}          → {"durum":"taraniyor|bitti|hata","sayfa":3,"hata":null}
//   GET    /is/{id}/{sıra}   → image/jpeg (1'den başlar)
//   DELETE /is/{id}          → sayfalar bellekten silinir
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace Kopru
{
    public class Sunucu
    {
        private readonly int port;
        private readonly Tarayici tarayici;
        private TcpListener dinleyici;
        private volatile bool calis;

        private readonly Eslesme eslesme;
        private static readonly Regex YayinKaynagi = new Regex(@"^https://araclar\.4d1a\.com$", RegexOptions.IgnoreCase);
        // Kurulu 4D1A Optik Okuma programının sayfa adresi; internetteki bir sayfa bu adresi taşıyamaz.
        public const string ProgramKaynagi = "app://optik";
        private static readonly Regex YerelKaynak = new Regex(@"^http://(localhost|127\.0\.0\.1)(:\d+)?$", RegexOptions.IgnoreCase);
        private readonly Regex izinliHost;

        public Sunucu(int port, Tarayici tarayici, Eslesme eslesme)
        {
            this.port = port; this.tarayici = tarayici; this.eslesme = eslesme;
            izinliHost = new Regex(@"^(127\.0\.0\.1|localhost):" + port + "$", RegexOptions.IgnoreCase);
        }

        private bool KaynakIzinli(string kaynak)
        {
            return YayinKaynagi.IsMatch(kaynak) || kaynak == ProgramKaynagi || (Ayarlar.GelistiriciModu && YerelKaynak.IsMatch(kaynak));
        }

        public void Baslat()
        {
            dinleyici = new TcpListener(IPAddress.Loopback, port);
            dinleyici.Start(); calis = true;
            var t = new Thread(() =>
            {
                while (calis)
                {
                    TcpClient c;
                    try { c = dinleyici.AcceptTcpClient(); } catch { if (!calis) break; continue; }
                    ThreadPool.QueueUserWorkItem(_ => Isle(c));
                }
            }) { IsBackground = true };
            t.Start();
        }
        public void Durdur() { calis = false; try { dinleyici.Stop(); } catch { } }

        private void Isle(TcpClient c)
        {
            using (c)
            {
                try
                {
                    c.ReceiveTimeout = 10000; c.SendTimeout = 30000;
                    var s = c.GetStream();
                    string yontem, yol; Dictionary<string, string> basliklar; byte[] govde;
                    if (!Oku(s, out yontem, out yol, out basliklar, out govde)) return;
                    string host; basliklar.TryGetValue("host", out host);
                    if (host == null || !izinliHost.IsMatch(host)) { Yaz(s, 403, "application/json", Json("{\"hata\":\"Geçersiz adres.\"}"), null); return; }
                    string kaynak; basliklar.TryGetValue("origin", out kaynak);
                    if (kaynak == null || !KaynakIzinli(kaynak)) { Yaz(s, 403, "application/json", Json("{\"hata\":\"Bu sayfanın köprüyü kullanma izni yok.\"}"), null); return; }

                    if (yontem == "OPTIONS") { Yaz(s, 204, null, new byte[0], kaynak, true); return; }
                    string anahtar; basliklar.TryGetValue("x-kopru-anahtar", out anahtar);
                    bool eslesik = eslesme.Gecerli(kaynak, anahtar);
                    if (yontem == "POST" && yol == "/eslestir")
                    {
                        if (eslesik) { Yaz(s, 200, "application/json", Json("{\"anahtar\":" + Str(anahtar) + "}"), kaynak); return; }
                        var yeni = eslesme.Iste(kaynak);
                        if (yeni == null) { Yaz(s, 403, "application/json", Json("{\"hata\":\"Eşleştirme onaylanmadı. Köprünün sorduğu pencerede İzin ver'i seçin.\"}"), kaynak); return; }
                        Yaz(s, 200, "application/json", Json("{\"anahtar\":" + Str(yeni) + "}"), kaynak); return;
                    }
                    if (yontem == "GET" && yol == "/durum")
                    {
                        var sb = new StringBuilder("{\"surum\":\"" + Program.Surum + "\",\"eslesik\":" + (eslesik ? "true" : "false"));
                        if (eslesik)
                        {
                            sb.Append(",\"cihazlar\":[");
                            var list = new List<Cihaz>();
                            try { list = tarayici.Cihazlar(); } catch { }
                            for (int i = 0; i < list.Count; i++) sb.Append(i > 0 ? "," : "").Append("{\"id\":").Append(Str(list[i].Id)).Append(",\"ad\":").Append(Str(list[i].Ad)).Append(",\"yol\":").Append(Str(list[i].Yol)).Append("}");
                            sb.Append("]");
                        }
                        sb.Append("}");
                        Yaz(s, 200, "application/json", Json(sb.ToString()), kaynak); return;
                    }
                    if (!eslesik) { Yaz(s, 401, "application/json", Json("{\"hata\":\"Köprü bu sayfayla eşleşmemiş.\"}"), kaynak); return; }
                    if (yontem == "POST" && yol == "/yetenek")
                    {
                        var g = Encoding.UTF8.GetString(govde ?? new byte[0]);
                        try
                        {
                            var y = tarayici.Yetenekler(Alan(g, "cihaz"));
                            Yaz(s, 200, "application/json", Json("{\"besleyici\":" + B(y.Besleyici) + ",\"cift\":" + B(y.CiftYuz) + ",\"bos\":" + B(y.BosAtla) + "}"), kaynak);
                        }
                        catch (Exception ex) { Yaz(s, 409, "application/json", Json("{\"hata\":" + Str(ex.Message) + "}"), kaynak); }
                        return;
                    }
                    if (yontem == "POST" && yol == "/tara")
                    {
                        var g = Encoding.UTF8.GetString(govde ?? new byte[0]);
                        var cihaz = Alan(g, "cihaz");
                        int dpi; if (!int.TryParse(Alan(g, "dpi") ?? "200", out dpi)) dpi = 200;
                        var ayar = new TaramaAyari
                        {
                            Dpi = Math.Max(100, Math.Min(400, dpi)),
                            Renkli = (Alan(g, "renk") ?? "gri") == "renkli",
                            Cift = (Alan(g, "cift") ?? "false") == "true",
                            BosAtla = (Alan(g, "bos") ?? "true") == "true"
                        };
                        try
                        {
                            var isi = tarayici.Baslat(cihaz, ayar);
                            Yaz(s, 200, "application/json", Json("{\"is\":\"" + isi.Id + "\"}"), kaynak);
                        }
                        catch (InvalidOperationException ex) { Yaz(s, 409, "application/json", Json("{\"hata\":" + Str(ex.Message) + "}"), kaynak); }
                        return;
                    }
                    var m = Regex.Match(yol, @"^/is/([0-9a-f]{12})(?:/(\d+))?$");
                    if (yontem == "DELETE" && m.Success && !m.Groups[2].Success)
                    {
                        tarayici.Sil(m.Groups[1].Value);
                        Yaz(s, 204, null, new byte[0], kaynak); return;
                    }
                    if (yontem == "GET" && m.Success)
                    {
                        var isi = tarayici.Is(m.Groups[1].Value);
                        if (isi == null) { Yaz(s, 404, "application/json", Json("{\"hata\":\"Tarama bulunamadı.\"}"), kaynak); return; }
                        if (!m.Groups[2].Success)
                        {
                            Yaz(s, 200, "application/json", Json("{\"durum\":\"" + isi.Durum + "\",\"sayfa\":" + isi.Sayi + ",\"hata\":" + (isi.Hata == null ? "null" : Str(isi.Hata)) + "}"), kaynak);
                            return;
                        }
                        int k = int.Parse(m.Groups[2].Value) - 1; byte[] sayfa = null;
                        lock (isi.Sayfalar) { if (k >= 0 && k < isi.Sayfalar.Count) { sayfa = isi.Sayfalar[k]; } }
                        if (sayfa == null) { Yaz(s, 404, "application/json", Json("{\"hata\":\"Sayfa yok.\"}"), kaynak); return; }
                        Yaz(s, 200, "image/jpeg", sayfa, kaynak); return;
                    }
                    Yaz(s, 404, "application/json", Json("{\"hata\":\"Bilinmeyen istek.\"}"), kaynak);
                }
                catch (IOException) { }
                catch (Exception) { }
            }
        }

        private static bool Oku(Stream s, out string yontem, out string yol, out Dictionary<string, string> basliklar, out byte[] govde)
        {
            yontem = yol = null; basliklar = new Dictionary<string, string>(); govde = null;
            var bas = new MemoryStream(); int son = 0, b;
            while ((b = s.ReadByte()) != -1)
            {
                bas.WriteByte((byte)b); son = (son << 8) | b;
                if ((son & 0xFFFFFFFF) == 0x0D0A0D0A) break;
                if (bas.Length > 16384) return false;
            }
            var satirlar = Encoding.ASCII.GetString(bas.ToArray()).Split(new[] { "\r\n" }, StringSplitOptions.None);
            var ilk = satirlar[0].Split(' ');
            if (ilk.Length < 2) return false;
            yontem = ilk[0].ToUpperInvariant(); yol = ilk[1].Split('?')[0];
            for (int i = 1; i < satirlar.Length; i++)
            {
                int p = satirlar[i].IndexOf(':'); if (p <= 0) continue;
                basliklar[satirlar[i].Substring(0, p).Trim().ToLowerInvariant()] = satirlar[i].Substring(p + 1).Trim();
            }
            string uz; int n;
            if (basliklar.TryGetValue("content-length", out uz) && int.TryParse(uz, out n) && n > 0 && n < 65536)
            {
                govde = new byte[n]; int okunan = 0;
                while (okunan < n) { int r = s.Read(govde, okunan, n - okunan); if (r <= 0) break; okunan += r; }
            }
            return true;
        }

        private static void Yaz(Stream s, int kod, string tur, byte[] govde, string kaynak, bool onIstek = false)
        {
            var sb = new StringBuilder();
            sb.Append("HTTP/1.1 ").Append(kod).Append(' ').Append(kod == 200 ? "OK" : kod == 204 ? "No Content" : kod == 401 ? "Unauthorized" : kod == 403 ? "Forbidden" : kod == 404 ? "Not Found" : kod == 409 ? "Conflict" : "Error").Append("\r\n");
            if (tur != null) sb.Append("Content-Type: ").Append(tur).Append(tur.StartsWith("application/json") ? "; charset=utf-8" : "").Append("\r\n");
            sb.Append("Content-Length: ").Append(govde.Length).Append("\r\n");
            sb.Append("Cache-Control: no-store\r\nConnection: close\r\nX-Content-Type-Options: nosniff\r\n");
            if (kaynak != null)
            {
                sb.Append("Access-Control-Allow-Origin: ").Append(kaynak).Append("\r\nVary: Origin\r\n");
                if (onIstek) sb.Append("Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type, Accept, X-Kopru-Anahtar\r\nAccess-Control-Allow-Private-Network: true\r\nAccess-Control-Max-Age: 600\r\n");
            }
            sb.Append("\r\n");
            var h = Encoding.ASCII.GetBytes(sb.ToString());
            s.Write(h, 0, h.Length); s.Write(govde, 0, govde.Length); s.Flush();
        }

        private static string B(bool b) { return b ? "true" : "false"; }
        private static byte[] Json(string j) { return Encoding.UTF8.GetBytes(j); }
        private static string Str(string v)
        {
            if (v == null) return "null";
            var sb = new StringBuilder("\"");
            foreach (var ch in v)
            {
                if (ch == '"' || ch == '\\') sb.Append('\\').Append(ch);
                else if (ch < 0x20) sb.Append("\\u").Append(((int)ch).ToString("x4"));
                else sb.Append(ch);
            }
            return sb.Append('"').ToString();
        }
        /// <summary>Düz JSON nesnesinden tek alan okur (iç içe yapı beklenmez).</summary>
        private static string Alan(string json, string ad)
        {
            var m = Regex.Match(json, "\"" + Regex.Escape(ad) + "\"\\s*:\\s*(\"((?:[^\"\\\\]|\\\\.)*)\"|[^,}\\s]+)");
            if (!m.Success) return null;
            return m.Groups[2].Success ? Regex.Unescape(m.Groups[2].Value) : m.Groups[1].Value;
        }
    }
}
