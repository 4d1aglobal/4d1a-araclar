// Yalnızca 127.0.0.1'de dinleyen küçük HTTP sunucusu. Protokol Windows köprüsüyle (kopru/Sunucu.cs) aynıdır,
// böylece web/optik-okuma/kopru.js iki sistemde de değişmeden çalışır. Üç katmanlı koruma:
//  1) Host başlığı yalnızca 127.0.0.1:47115 / localhost:47115 olabilir (DNS rebinding koruması).
//  2) Origin yalnızca Kaynaklar.swift'teki adresler olabilir.
//  3) Eşleştirme: kullanıcı onaylarsa sayfaya bir anahtar verilir; sonraki istekler X-Kopru-Anahtar başlığıyla gelir.
import Darwin
import Foundation

final class Sunucu {
    private let port: UInt16
    private let tarayici: Tarayici
    private let eslesme: Eslesme
    private var dinleyici: Int32 = -1
    private let kuyruk = DispatchQueue(label: "com.4d1a.tarama-koprusu.istek", attributes: .concurrent)

    init(port: UInt16, tarayici: Tarayici, eslesme: Eslesme) {
        self.port = port; self.tarayici = tarayici; self.eslesme = eslesme
    }

    func baslat() throws {
        let s = socket(AF_INET, SOCK_STREAM, 0)
        guard s >= 0 else { throw POSIXError(.init(rawValue: errno) ?? .EIO) }
        var bir: Int32 = 1
        setsockopt(s, SOL_SOCKET, SO_REUSEADDR, &bir, socklen_t(MemoryLayout<Int32>.size))
        var a = sockaddr_in()
        a.sin_len = UInt8(MemoryLayout<sockaddr_in>.size); a.sin_family = sa_family_t(AF_INET)
        a.sin_port = port.bigEndian; a.sin_addr.s_addr = inet_addr("127.0.0.1")
        let sonuc = withUnsafePointer(to: &a) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { bind(s, $0, socklen_t(MemoryLayout<sockaddr_in>.size)) }
        }
        guard sonuc == 0, listen(s, 16) == 0 else {
            let h = errno; close(s); throw POSIXError(.init(rawValue: h) ?? .EIO)
        }
        _ = fcntl(s, F_SETFD, FD_CLOEXEC)
        dinleyici = s
        Thread.detachNewThread { [self] in
            while true {
                let c = accept(s, nil, nil)
                if c < 0 { if errno == EINTR || errno == ECONNABORTED { continue }; if errno == EMFILE || errno == ENFILE { usleep(100_000); continue }; return }
                kuyruk.async { self.isle(c); close(c) }
            }
        }
    }

    // MARK: istek

    private struct Istek { var yontem = ""; var yol = ""; var baslik: [String: String] = [:]; var govde = Data() }

    private func isle(_ c: Int32) {
        var bir: Int32 = 1
        setsockopt(c, SOL_SOCKET, SO_NOSIGPIPE, &bir, socklen_t(MemoryLayout<Int32>.size))
        var al = timeval(tv_sec: 10, tv_usec: 0), ver = timeval(tv_sec: 30, tv_usec: 0)
        setsockopt(c, SOL_SOCKET, SO_RCVTIMEO, &al, socklen_t(MemoryLayout<timeval>.size))
        setsockopt(c, SOL_SOCKET, SO_SNDTIMEO, &ver, socklen_t(MemoryLayout<timeval>.size))
        guard let i = oku(c) else { return }

        guard let host = i.baslik["host"]?.lowercased(), host == "127.0.0.1:\(port)" || host == "localhost:\(port)" else {
            yaz(c, 403, ["hata": "Geçersiz adres."], nil); return
        }
        guard let kaynak = i.baslik["origin"], Kaynaklar.izinliMi(kaynak) else {
            yaz(c, 403, ["hata": "Bu sayfanın köprüyü kullanma izni yok."], nil); return
        }
        if i.yontem == "OPTIONS" { yaz(c, 204, nil, Data(), kaynak, onIstek: true); return }

        let anahtar = i.baslik["x-kopru-anahtar"]
        let eslesik = eslesme.gecerli(kaynak, anahtar)
        switch (i.yontem, i.yol) {
        case ("POST", "/eslestir"):
            if eslesik { yaz(c, 200, ["anahtar": anahtar!], kaynak); return }
            guard let yeni = eslesme.iste(kaynak) else {
                yaz(c, 403, ["hata": "Eşleştirme onaylanmadı. Köprünün sorduğu pencerede İzin ver'i seçin."], kaynak); return
            }
            yaz(c, 200, ["anahtar": yeni], kaynak); return
        case ("GET", "/durum"):
            var j: [String: Any] = ["surum": surum, "eslesik": eslesik]
            if eslesik { j["cihazlar"] = tarayici.cihazlar().map { ["id": $0.id, "ad": $0.ad, "yol": $0.yol] } }
            yaz(c, 200, j, kaynak); return
        default: break
        }
        guard eslesik else { yaz(c, 401, ["hata": "Köprü bu sayfayla eşleşmemiş."], kaynak); return }

        let g = (try? JSONSerialization.jsonObject(with: i.govde)) as? [String: Any] ?? [:]
        switch (i.yontem, i.yol) {
        case ("POST", "/yetenek"):
            do {
                let y = try tarayici.yetenekler(g["cihaz"] as? String ?? "")
                yaz(c, 200, ["besleyici": y.besleyici, "cift": y.cift, "bos": y.bos], kaynak)
            } catch { yaz(c, 409, ["hata": error.localizedDescription], kaynak) }
            return
        case ("POST", "/tara"):
            let dpi = (g["dpi"] as? NSNumber)?.intValue ?? 200
            let ayar = TaramaAyari(dpi: max(100, min(400, dpi)), renkli: g["renk"] as? String == "renkli",
                                   cift: g["cift"] as? Bool ?? false, bosAtla: g["bos"] as? Bool ?? true)
            do { yaz(c, 200, ["is": try tarayici.baslat(g["cihaz"] as? String, ayar).id], kaynak) }
            catch { yaz(c, 409, ["hata": error.localizedDescription], kaynak) }
            return
        default: break
        }

        guard i.yol.range(of: #"^/is/[0-9a-f]{12}(/[0-9]{1,6})?$"#, options: .regularExpression) != nil else {
            yaz(c, 404, ["hata": "Bilinmeyen istek."], kaynak); return
        }
        let p = i.yol.split(separator: "/").map(String.init)
        if i.yontem == "DELETE", p.count == 2 { tarayici.sil(p[1]); yaz(c, 204, nil, Data(), kaynak); return }
        guard i.yontem == "GET" else { yaz(c, 404, ["hata": "Bilinmeyen istek."], kaynak); return }
        guard let isi = tarayici.isiBul(p[1]) else { yaz(c, 404, ["hata": "Tarama bulunamadı."], kaynak); return }
        if p.count == 2 {
            let o = isi.ozet
            yaz(c, 200, ["durum": o.durum.rawValue, "sayfa": o.sayi, "hata": o.hata ?? NSNull()], kaynak); return
        }
        guard let s = isi.sayfa(Int(p[2]) ?? 0) else { yaz(c, 404, ["hata": "Sayfa yok."], kaynak); return }
        yaz(c, 200, "image/jpeg", s, kaynak)
    }

    private func oku(_ c: Int32) -> Istek? {
        var ham = Data(), t = [UInt8](repeating: 0, count: 4096)
        let ayrac = Data("\r\n\r\n".utf8)
        var son: Range<Data.Index>?
        while son == nil {
            let n = recv(c, &t, t.count, 0)
            if n <= 0 { return nil }
            ham.append(contentsOf: t[0 ..< n])
            son = ham.range(of: ayrac)
            if son == nil && ham.count > 16384 { return nil }
        }
        guard let bas = String(data: ham[..<son!.lowerBound], encoding: .isoLatin1) else { return nil }
        let satir = bas.components(separatedBy: "\r\n"), ilk = satir[0].components(separatedBy: " ")
        guard ilk.count >= 2 else { return nil }
        var i = Istek()
        i.yontem = ilk[0].uppercased(); i.yol = ilk[1].components(separatedBy: "?")[0]
        for s in satir.dropFirst() {
            guard let k = s.firstIndex(of: ":") else { continue }
            i.baslik[s[..<k].trimmingCharacters(in: .whitespaces).lowercased()] = s[s.index(after: k)...].trimmingCharacters(in: .whitespaces)
        }
        i.govde = Data(ham[son!.upperBound...])
        let uzunluk = Int(i.baslik["content-length"] ?? "0") ?? 0
        guard uzunluk >= 0, uzunluk < 65536 else { return nil }
        while i.govde.count < uzunluk {
            let n = recv(c, &t, t.count, 0)
            if n <= 0 { return nil }
            i.govde.append(contentsOf: t[0 ..< n])
        }
        return i
    }

    // MARK: yanıt

    private func yaz(_ c: Int32, _ kod: Int, _ j: [String: Any], _ kaynak: String?) {
        yaz(c, kod, "application/json; charset=utf-8", (try? JSONSerialization.data(withJSONObject: j)) ?? Data("{}".utf8), kaynak)
    }

    private func yaz(_ c: Int32, _ kod: Int, _ tur: String?, _ govde: Data, _ kaynak: String?, onIstek: Bool = false) {
        let ad = [200: "OK", 204: "No Content", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 409: "Conflict"][kod] ?? "Error"
        var b = "HTTP/1.1 \(kod) \(ad)\r\n"
        if let tur { b += "Content-Type: \(tur)\r\n" }
        b += "Content-Length: \(govde.count)\r\nCache-Control: no-store\r\nConnection: close\r\nX-Content-Type-Options: nosniff\r\n"
        if let kaynak { // izin listesinden geçtiği için satır sonu içeremez
            b += "Access-Control-Allow-Origin: \(kaynak)\r\nVary: Origin\r\n"
            if onIstek {
                b += "Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type, Accept, X-Kopru-Anahtar\r\n"
                b += "Access-Control-Allow-Private-Network: true\r\nAccess-Control-Max-Age: 600\r\n"
            }
        }
        (Data((b + "\r\n").utf8) + govde).withUnsafeBytes { p in
            var g = 0
            while g < p.count {
                let n = send(c, p.baseAddress! + g, p.count - g, 0)
                if n <= 0 { return }
                g += n
            }
        }
    }
}
