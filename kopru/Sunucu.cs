// Yalnızca 127.0.0.1'de dinleyen küçük HTTP sunucusu. İstekler yalnızca izin verilen sayfalardan kabul edilir
// (Origin denetimi + CORS + Chrome'un yerel ağ erişimi ön isteği).
//   GET  /durum            → {"surum":"1.0.0","cihazlar":[{"id":"…","ad":"…"}]}
//   POST /tara             {"cihaz":"…","dpi":200,"renk":"gri","cift":false} → {"is":"…"}
//   GET  /is/{id}          → {"durum":"taraniyor|bitti|hata","sayfa":3,"hata":null}
//   GET  /is/{id}/{sıra}   → image/jpeg (1'den başlar)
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

        private static readonly Regex IzinliKaynak = new Regex(@"^(https://araclar\.4d1a\.com|http://(localhost|127\.0\.0\.1)(:\d+)?)$", RegexOptions.IgnoreCase);

        public Sunucu(int port, Tarayici tarayici) { this.port = port; this.tarayici = tarayici; }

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
                    string kaynak; basliklar.TryGetValue("origin", out kaynak);
                    bool izinli = kaynak == null || IzinliKaynak.IsMatch(kaynak);
                    if (!izinli) { Yaz(s, 403, "application/json", Json("{\"hata\":\"Bu sayfanın köprüyü kullanma izni yok.\"}"), null); return; }

                    if (yontem == "OPTIONS") { Yaz(s, 204, null, new byte[0], kaynak, true); return; }
                    if (yontem == "GET" && yol == "/durum")
                    {
                        var sb = new StringBuilder("{\"surum\":\"" + Program.Surum + "\",\"cihazlar\":[");
                        var list = new List<Cihaz>();
                        try { list = tarayici.Cihazlar(); } catch { }
                        for (int i = 0; i < list.Count; i++) sb.Append(i > 0 ? "," : "").Append("{\"id\":").Append(Str(list[i].Id)).Append(",\"ad\":").Append(Str(list[i].Ad)).Append("}");
                        sb.Append("]}");
                        Yaz(s, 200, "application/json", Json(sb.ToString()), kaynak); return;
                    }
                    if (kaynak == null) { Yaz(s, 403, "application/json", Json("{\"hata\":\"Tarama yalnızca optik okuma sayfasından başlatılabilir.\"}"), null); return; }
                    if (yontem == "POST" && yol == "/tara")
                    {
                        var g = Encoding.UTF8.GetString(govde ?? new byte[0]);
                        var cihaz = Alan(g, "cihaz");
                        int dpi; if (!int.TryParse(Alan(g, "dpi") ?? "200", out dpi)) dpi = 200;
                        dpi = Math.Max(100, Math.Min(400, dpi));
                        var renkli = (Alan(g, "renk") ?? "gri") == "renkli";
                        var cift = (Alan(g, "cift") ?? "false") == "true";
                        try
                        {
                            var isi = tarayici.Baslat(cihaz, dpi, renkli, cift);
                            Yaz(s, 200, "application/json", Json("{\"is\":\"" + isi.Id + "\"}"), kaynak);
                        }
                        catch (InvalidOperationException ex) { Yaz(s, 409, "application/json", Json("{\"hata\":" + Str(ex.Message) + "}"), kaynak); }
                        return;
                    }
                    var m = Regex.Match(yol, @"^/is/([0-9a-f]{12})(?:/(\d+))?$");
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
            sb.Append("HTTP/1.1 ").Append(kod).Append(' ').Append(kod == 200 ? "OK" : kod == 204 ? "No Content" : kod == 403 ? "Forbidden" : kod == 404 ? "Not Found" : kod == 409 ? "Conflict" : "Error").Append("\r\n");
            if (tur != null) sb.Append("Content-Type: ").Append(tur).Append(tur.StartsWith("application/json") ? "; charset=utf-8" : "").Append("\r\n");
            sb.Append("Content-Length: ").Append(govde.Length).Append("\r\n");
            sb.Append("Cache-Control: no-store\r\nConnection: close\r\nX-Content-Type-Options: nosniff\r\n");
            if (kaynak != null)
            {
                sb.Append("Access-Control-Allow-Origin: ").Append(kaynak).Append("\r\nVary: Origin\r\n");
                if (onIstek) sb.Append("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type, Accept\r\nAccess-Control-Allow-Private-Network: true\r\nAccess-Control-Max-Age: 600\r\n");
            }
            sb.Append("\r\n");
            var h = Encoding.ASCII.GetBytes(sb.ToString());
            s.Write(h, 0, h.Length); s.Write(govde, 0, govde.Length); s.Flush();
        }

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
