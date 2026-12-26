// Yalnızca sınama derlemesine girer (derle.sh --sinama); dağıtılan programda bu dosya yoktur.
// Gerçek tarayıcının yerini tutmaz: protokolü, sayfa birleştirmeyi ve boş sayfa ayıklamayı sınar.
import Foundation

final class SahteArka: TaramaArkasi {
    private let sinifta = [Cihaz(id: "icc:tam", ad: "Sahte besleyici ğüşİ \"x\"", yol: "icc"), Cihaz(id: "icc:sikisik", ad: "Sahte sıkışan", yol: "icc"),
                           Cihaz(id: "icc:bosdeste", ad: "Sahte boş deste", yol: "icc"), Cihaz(id: "icc:cam", ad: "Sahte cam", yol: "icc")]
    func cihazlar() -> [Cihaz] { sinifta }
    func yetenekler(_ id: String) throws -> Yetenek {
        guard sinifta.contains(where: { $0.id == id }) else { throw KopruHatasi.bulunamadi }
        return id == "icc:cam" ? Yetenek() : Yetenek(besleyici: true, cift: true, bos: true)
    }

    /// Sayfa içeriği: üst solda sıra numarası kadar siyah kare (sınama sırayı bundan okur); 0 = boş yüz.
    private func ver(_ b: SayfaBirlestirici, _ kare: Int, renkli: Bool, _ sayfa: (HamSayfa) -> Void) {
        let g = 827, y = 1169, k = renkli ? 3 : 1, satir = (g * k + 3) / 4 * 4 // satır sonu dolgusu da sınansın
        var d = Data(repeating: 236, count: satir * y)
        for n in 0 ..< kare { for i in 200 ..< 240 { for j in (100 + n * 60) ..< (140 + n * 60) { for x in 0 ..< k { d[i * satir + j * k + x] = 20 } } } }
        var s = 0
        while s < y {
            let n = min(100, y - s)
            b.ekle(Parca(genislik: g, yukseklik: y, satirBayt: satir, pikselBit: 8 * k, bilesenBit: 8, bilesen: k, buyukUclu: false,
                         ilkSatir: s, satirSayisi: n, veri: d.subdata(in: s * satir ..< (s + n) * satir))).forEach(sayfa)
            s += n
        }
        // sayfa sonundan sonra gelen fazlalık yeni sayfa sayılmamalı
        b.ekle(Parca(genislik: g, yukseklik: y, satirBayt: satir, pikselBit: 8 * k, bilesenBit: 8, bilesen: k, buyukUclu: false,
                     ilkSatir: y, satirSayisi: 10, veri: Data(count: satir * 10))).forEach(sayfa)
    }

    func tara(_ id: String, _ ayar: TaramaAyari, sayfa: @escaping (HamSayfa) -> Void) throws {
        let b = SayfaBirlestirici()
        for n in 1 ... 3 {
            usleep(300_000)
            if id == "icc:sikisik" && n == 3 { throw KopruHatasi("Kâğıt sıkıştı.") }
            ver(b, id == "icc:bosdeste" ? 0 : n, renkli: ayar.renkli, sayfa)
            if ayar.cift { ver(b, 0, renkli: ayar.renkli, sayfa) }
        }
        if let s = b.bitir() { sayfa(s) }
    }
}
