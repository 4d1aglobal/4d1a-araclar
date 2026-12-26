// Tarama işleri: aynı anda tek tarama, sayfalar yalnızca bellekte, alınmayan sayfalar 30 dakikada silinir.
// Cihazla konuşan kısım TaramaArkasi'dır (gerçekte ImageCaptureCore, sınamada sahte cihaz).
import Foundation

struct Cihaz { let id: String; let ad: String; let yol: String }
struct Yetenek { var besleyici = false; var cift = false; var bos = false }
struct TaramaAyari { var dpi = 200; var renkli = false; var cift = false; var bosAtla = true }

struct KopruHatasi: LocalizedError {
    let ileti: String
    init(_ ileti: String) { self.ileti = ileti }
    var errorDescription: String? { ileti }
    static let bulunamadi = KopruHatasi("Tarayıcı bulunamadı. Cihazın açık ve bağlı olduğunu kontrol edin.")
    static let mesgul = KopruHatasi("Şu anda başka bir tarama sürüyor.")
}

protocol TaramaArkasi: AnyObject {
    func cihazlar() -> [Cihaz]
    /// Yanıt gelene kadar bekler; ana iş parçacığından çağrılmaz.
    func yetenekler(_ id: String) throws -> Yetenek
    /// Besleyicideki bütün kâğıtları tarar; her sayfada `sayfa` çağrılır. Bitene kadar bekler.
    func tara(_ id: String, _ ayar: TaramaAyari, sayfa: @escaping (HamSayfa) -> Void) throws
}

final class TaramaIsi {
    enum Durum: String { case taraniyor, bitti, hata }
    struct Ozet { let durum: Durum; let sayi: Int; let hata: String? }
    let id = (0 ..< 6).map { _ in String(format: "%02x", UInt8.random(in: 0 ... 255)) }.joined()
    private let kilit = NSLock()
    private var durum = Durum.taraniyor
    private var hata: String?
    private var sayfalar: [Data] = []
    // aşağıdaki ikisi Tarayici.kilit altında okunur ve yazılır
    fileprivate var sonErisim = Date()
    fileprivate var silinecek = false

    private func kilitli<T>(_ f: () -> T) -> T { kilit.lock(); defer { kilit.unlock() }; return f() }
    var ozet: Ozet { kilitli { Ozet(durum: durum, sayi: sayfalar.count, hata: hata) } }
    func sayfa(_ n: Int) -> Data? { kilitli { n >= 1 && n <= sayfalar.count ? sayfalar[n - 1] : nil } }
    fileprivate func ekle(_ d: Data) { kilitli { sayfalar.append(d) } }
    fileprivate func bitir(_ d: Durum, _ h: String?) { kilitli { durum = d; hata = h } }
    fileprivate func bosalt() { kilitli { sayfalar.removeAll() } }
}

final class Tarayici {
    private let arka: TaramaArkasi
    private let kilit = NSLock()
    private var isler: [String: TaramaIsi] = [:]
    private var calisiyor = false
    private var zamanlayici: DispatchSourceTimer?

    init(_ arka: TaramaArkasi) {
        self.arka = arka
        let z = DispatchSource.makeTimerSource(queue: .global(qos: .utility))
        z.schedule(deadline: .now() + 60, repeating: 60)
        z.setEventHandler { [weak self] in self?.temizle() }
        z.resume(); zamanlayici = z
    }

    private func kilitli<T>(_ f: () throws -> T) rethrows -> T { kilit.lock(); defer { kilit.unlock() }; return try f() }

    private func temizle() {
        kilitli {
            for (k, i) in isler where i.ozet.durum != .taraniyor && (i.silinecek || Date().timeIntervalSince(i.sonErisim) > 1800) {
                i.bosalt(); isler[k] = nil
            }
        }
    }

    private func cihaziAl() throws { try kilitli { if calisiyor { throw KopruHatasi.mesgul }; calisiyor = true } }
    private func cihaziBirak() { kilitli { calisiyor = false } }

    func cihazlar() -> [Cihaz] { arka.cihazlar() }

    func yetenekler(_ id: String) throws -> Yetenek {
        try cihaziAl(); defer { cihaziBirak() }
        return try arka.yetenekler(id)
    }

    func isiBul(_ id: String) -> TaramaIsi? { kilitli { isler[id]?.sonErisim = Date(); return isler[id] } }

    /// Sayfa tüm görüntüleri aldıktan sonra işi bellekten siler; tarama sürüyorsa bitince silinir.
    func sil(_ id: String) {
        kilitli {
            guard let i = isler[id] else { return }
            if i.ozet.durum == .taraniyor { i.silinecek = true; return }
            i.bosalt(); isler[id] = nil
        }
    }

    /// Taramayı arka planda başlatır. Aynı anda tek tarama yapılır.
    func baslat(_ cihaz: String?, _ ayar: TaramaAyari) throws -> TaramaIsi {
        try cihaziAl()
        let isi = TaramaIsi()
        kilitli { isler[isi.id] = isi }
        DispatchQueue.global(qos: .userInitiated).async { [self] in
            defer { cihaziBirak(); temizle() }
            var atilan = 0, bozuk = 0
            do {
                guard let id = cihaz.flatMap({ $0.isEmpty ? nil : $0 }) ?? arka.cihazlar().first?.id else { throw KopruHatasi.bulunamadi }
                try arka.tara(id, ayar) { ham in
                    autoreleasepool {
                        guard let r = Goruntu.resim(ham) else { bozuk += 1; return }
                        if ayar.bosAtla && Goruntu.bosMu(r) { atilan += 1; return }
                        if let j = Goruntu.jpeg(r, dpi: ayar.dpi) { isi.ekle(j) } else { bozuk += 1 }
                    }
                }
                let n = isi.ozet.sayi
                if bozuk > 0 { throw KopruHatasi("\(bozuk) sayfanın görüntüsü çözülemedi.") } // eksik deste tamamlandı sanılmasın
                if n == 0 {
                    throw KopruHatasi(atilan > 0 ? "Taranan \(atilan) sayfanın hepsi boş. Kâğıtları besleyiciye doğru yönde yerleştirin ya da \"Boş sayfaları at\" seçeneğini kapatın."
                                                 : "Tarayıcı hiç sayfa vermedi. Besleyicide kâğıt olduğunu kontrol edin.")
                }
                isi.bitir(.bitti, nil)
            } catch {
                let n = isi.ozet.sayi, ileti = error.localizedDescription
                if n > 0 { isi.bitir(.bitti, "Tarama \(n). sayfadan sonra yarıda kaldı: \(ileti)") } else { isi.bitir(.hata, ileti) }
            }
        }
        return isi
    }
}
