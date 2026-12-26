// Tarayıcının parça parça verdiği satırları sayfaya birleştirir, boş arka yüzü ayıklar ve JPEG'e çevirir.
// Her şey bellekte yapılır; diske hiçbir sayfa yazılmaz (KVKK).
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

/// Tarayıcıdan gelen bir satır demeti (ImageCaptureCore'daki ICScannerBandData'nın sade karşılığı).
struct Parca {
    var genislik: Int
    var yukseklik: Int
    var satirBayt: Int
    var pikselBit: Int
    var bilesenBit: Int
    var bilesen: Int
    var buyukUclu: Bool
    var ilkSatir: Int
    var satirSayisi: Int
    var veri: Data
}

struct HamSayfa {
    var bicim: Parca
    var yukseklik: Int
    var veri: Data
}

/// Besleyiciden gelen sayfalar arka arkaya akar: satır sayacı başa dönünce ya da sayfa dolunca yeni sayfa başlar.
final class SayfaBirlestirici {
    private var bicim: Parca?
    private var tampon = Data()
    private var sonSatir = 0

    func ekle(_ p: Parca) -> [HamSayfa] {
        guard p.genislik > 0, p.yukseklik > 0, p.satirBayt > 0, p.satirSayisi > 0, p.ilkSatir >= 0,
              p.satirBayt * 8 >= p.genislik * p.pikselBit, p.satirBayt < 1 << 20, p.yukseklik < 1 << 17,
              p.ilkSatir < p.yukseklik else { return [] } // bazı sürücüler sayfa sonundan sonra da boş satır gönderir
        var cikan: [HamSayfa] = []
        if let b = bicim, p.ilkSatir < sonSatir || p.satirBayt != b.satirBayt || p.genislik != b.genislik {
            if let s = bitir() { cikan.append(s) }
        }
        if bicim == nil {
            bicim = p; bicim!.veri = Data()
            tampon = Data(repeating: 0xFF, count: p.satirBayt * p.yukseklik)
            sonSatir = 0
        }
        let toplam = bicim!.yukseklik
        let satir = min(p.satirSayisi, toplam - p.ilkSatir, p.veri.count / p.satirBayt)
        guard satir > 0 else { return cikan }
        let bas = p.ilkSatir * p.satirBayt, uzunluk = satir * p.satirBayt
        tampon.replaceSubrange(bas ..< bas + uzunluk, with: p.veri.prefix(uzunluk))
        sonSatir = p.ilkSatir + satir
        if sonSatir >= toplam, let s = bitir() { cikan.append(s) }
        return cikan
    }

    /// Elde kalan sayfayı verir (boyu önceden bilinmeyen kâğıtta sayfa kısa bitebilir).
    func bitir() -> HamSayfa? {
        defer { bicim = nil; tampon = Data(); sonSatir = 0 }
        guard let b = bicim, sonSatir > 0 else { return nil }
        return HamSayfa(bicim: b, yukseklik: sonSatir, veri: tampon.prefix(sonSatir * b.satirBayt))
    }
}

enum Goruntu {
    static func resim(_ s: HamSayfa) -> CGImage? {
        let b = s.bicim
        guard let saglayici = CGDataProvider(data: s.veri as CFData) else { return nil }
        var bilgi: UInt32 = 0
        let uzay: CGColorSpace
        if b.bilesen >= 3 {
            uzay = CGColorSpace(name: CGColorSpace.sRGB)!
            bilgi = b.pikselBit == b.bilesenBit * 4 ? CGImageAlphaInfo.noneSkipLast.rawValue : CGImageAlphaInfo.none.rawValue
        } else {
            uzay = CGColorSpaceCreateDeviceGray()
        }
        if b.bilesenBit == 16 { bilgi |= (b.buyukUclu ? CGBitmapInfo.byteOrder16Big : .byteOrder16Little).rawValue }
        // 1 bitlik taramada siyahın 0 mı 1 mi olduğu sürücüye göre değişir; kâğıdın çoğu beyaz olduğundan çoğunluk beyaz sayılır
        var cozum: [CGFloat]?
        if b.pikselBit == 1 {
            let bir = s.veri.reduce(0) { $0 + $1.nonzeroBitCount }
            if bir * 2 < s.veri.count * 8 { cozum = [1, 0] }
        }
        return CGImage(width: b.genislik, height: s.yukseklik, bitsPerComponent: b.bilesenBit, bitsPerPixel: b.pikselBit,
                       bytesPerRow: b.satirBayt, space: uzay, bitmapInfo: CGBitmapInfo(rawValue: bilgi), provider: saglayici,
                       decode: cozum, shouldInterpolate: false, intent: .defaultIntent)
    }

    static func jpeg(_ r: CGImage, dpi: Int) -> Data? {
        let cikis = NSMutableData()
        guard let h = CGImageDestinationCreateWithData(cikis, UTType.jpeg.identifier as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImage(h, r, [kCGImageDestinationLossyCompressionQuality: 0.85,
                                          kCGImagePropertyDPIWidth: dpi, kCGImagePropertyDPIHeight: dpi] as CFDictionary)
        return CGImageDestinationFinalize(h) ? cikis as Data : nil
    }

    /// Sayfa boş mu? Eşik bilerek çok düşüktür: tek bir dolu balon kadar koyuluk bile sayfayı "dolu" sayar,
    /// kararsız kalınan sayfa atılmaz. Kenardaki %4'lük şerit (besleyici gölgesi) sayılmaz.
    static func bosMu(_ r: CGImage) -> Bool {
        let g = r.width, y = r.height
        guard g > 50, y > 50 else { return false }
        var p = [UInt8](repeating: 255, count: g * y)
        let oldu = p.withUnsafeMutableBytes { t -> Bool in
            guard let c = CGContext(data: t.baseAddress, width: g, height: y, bitsPerComponent: 8, bytesPerRow: g,
                                    space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return false }
            c.draw(r, in: CGRect(x: 0, y: 0, width: g, height: y))
            return true
        }
        guard oldu else { return false }
        let kx = g / 25, ky = y / 25
        var say = [Int](repeating: 0, count: 256)
        p.withUnsafeBufferPointer { t in
            for i in ky ..< y - ky { for j in kx ..< g - kx { say[Int(t[i * g + j])] += 1 } }
        }
        let toplam = say.reduce(0, +)
        var kagit = 0, birikim = 0
        while birikim * 2 < toplam { birikim += say[kagit]; kagit += 1 } // ortanca parlaklık
        guard kagit > 120 else { return false } // çok koyu sayfa: boş kâğıt değil, atma
        let koyu = say[0 ..< max(0, kagit - 40)].reduce(0, +)
        return Double(koyu) < Double(toplam) * 0.0001
    }
}
