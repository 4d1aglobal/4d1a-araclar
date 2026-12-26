// Gerçek tarayıcı yolu: Apple'ın yerleşik ImageCaptureCore altyapısı (macOS'un "Görüntü Yakalama" uygulamasının kullandığı).
// USB ve ağ tarayıcıları, AirScan/eSCL cihazları ve üreticinin kurduğu ICA sürücüleri buradan görünür.
// Pakete üretici sürücüsü ya da SDK'sı konmaz; sürücü gerekiyorsa kurum kendisi kurar.
import Foundation
import ImageCaptureCore

final class IccArka: NSObject, TaramaArkasi, ICDeviceBrowserDelegate {
    private let gozcu = ICDeviceBrowser()
    private var bagli: [String: ICScannerDevice] = [:] // yalnızca ana iş parçacığında
    private let kilit = NSLock()
    private var liste: [Cihaz] = []
    private let baslangic = Date()

    /// Ana iş parçacığında çağrılır.
    func baslat() {
        gozcu.delegate = self
        let maske = ICDeviceTypeMask.scanner.rawValue
            | ICDeviceLocationTypeMask.local.rawValue | ICDeviceLocationTypeMask.shared.rawValue
            | ICDeviceLocationTypeMask.bonjour.rawValue | ICDeviceLocationTypeMask.bluetooth.rawValue
        if let m = ICDeviceTypeMask(rawValue: maske) { gozcu.browsedDeviceTypeMask = m }
        gozcu.start()
    }

    private static func kimlik(_ d: ICDevice) -> String { "icc:" + (d.persistentIDString ?? d.uuidString ?? d.name ?? "tarayici") }

    private func listeyiYenile() {
        let yeni = bagli.map { Cihaz(id: $0.key, ad: $0.value.name ?? "Tarayıcı", yol: "icc") }.sorted { ($0.ad, $0.id) < ($1.ad, $1.id) }
        kilit.lock(); liste = yeni; kilit.unlock()
    }

    func deviceBrowser(_ browser: ICDeviceBrowser, didAdd device: ICDevice, moreComing: Bool) {
        guard let t = device as? ICScannerDevice else { return }
        bagli[Self.kimlik(t)] = t; listeyiYenile()
    }

    func deviceBrowser(_ browser: ICDeviceBrowser, didRemove device: ICDevice, moreGoing: Bool) {
        for (k, d) in bagli where d === device { bagli[k] = nil }
        listeyiYenile()
    }

    func cihazlar() -> [Cihaz] {
        // köprü yeni açıldıysa macOS cihazları henüz bildirmemiş olabilir: ilk birkaç saniye kısa süre beklenir
        while true {
            kilit.lock(); let l = liste; kilit.unlock()
            if !l.isEmpty || Date().timeIntervalSince(baslangic) > 4 || Thread.isMainThread { return l }
            usleep(100_000)
        }
    }

    private func calistir(_ id: String, _ hazirla: @escaping (IccOturum) -> Void) throws {
        let bekle = DispatchSemaphore(value: 0)
        var sonuc: Error?
        DispatchQueue.main.async { [self] in
            guard let d = bagli[id] else { sonuc = KopruHatasi.bulunamadi; bekle.signal(); return }
            let o = IccOturum(d)
            hazirla(o)
            o.basla { hata in sonuc = hata; bekle.signal() }
        }
        bekle.wait()
        if let sonuc { throw sonuc }
    }

    func yetenekler(_ id: String) throws -> Yetenek {
        var y = Yetenek()
        try calistir(id) { o in
            o.birimHazir = { birim, oturum in
                if let b = birim as? ICScannerFunctionalUnitDocumentFeeder {
                    y = Yetenek(besleyici: true, cift: b.supportsDuplexScanning, bos: true) // boş sayfayı köprü kendisi ayıklar
                }
                oturum.kapat(nil)
            }
        }
        return y
    }

    func tara(_ id: String, _ ayar: TaramaAyari, sayfa: @escaping (HamSayfa) -> Void) throws {
        // JPEG'e çevirme ana iş parçacığını tutmasın; sayfalar sırayla işlenir
        let kuyruk = DispatchQueue(label: "com.4d1a.tarama-koprusu.sayfa")
        defer { kuyruk.sync {} }
        try calistir(id) { o in
            o.sayfaGeldi = { s in kuyruk.async { sayfa(s) } }
            o.birimHazir = { birim, oturum in oturum.tara(birim, ayar) }
        }
    }
}

/// Bir cihazla tek oturum: aç → hazır → besleyiciyi (yoksa camı) seç → iş → kapat. Hepsi ana iş parçacığında yürür.
private final class IccOturum: NSObject, ICScannerDeviceDelegate {
    private enum Asama { case acilis, secim, is_, kapanis, bitti }
    private let cihaz: ICScannerDevice
    private var asama = Asama.acilis
    private var bitince: ((Error?) -> Void)?
    private var sonuc: Error?
    private var kendisi: IccOturum? // cihaz delegeyi zayıf tutar; iş bitene kadar yaşasın
    private var bekleyen: DispatchWorkItem?
    private let birlestirici = SayfaBirlestirici()
    private var istenen = ICScannerFunctionalUnitType.documentFeeder

    var birimHazir: ((ICScannerFunctionalUnit, IccOturum) -> Void)?
    var sayfaGeldi: ((HamSayfa) -> Void)?

    init(_ cihaz: ICScannerDevice) { self.cihaz = cihaz }

    private func sure(_ saniye: Double, _ f: @escaping () -> Void) {
        bekleyen?.cancel()
        let w = DispatchWorkItem(block: f)
        bekleyen = w
        DispatchQueue.main.asyncAfter(deadline: .now() + saniye, execute: w)
    }

    func basla(_ bitince: @escaping (Error?) -> Void) {
        self.bitince = bitince; kendisi = self
        cihaz.delegate = self
        sure(45) { [weak self] in self?.kapat(KopruHatasi("Tarayıcı yanıt vermedi. Cihazı kapatıp açın, sonra tekrar deneyin.")) }
        cihaz.requestOpenSession()
    }

    func device(_ device: ICDevice, didOpenSessionWithError error: Error?) {
        guard asama == .acilis else { return }
        if let error { kapat(KopruHatasi("Tarayıcı açılamadı. Başka bir program kullanıyor olabilir. (\(error.localizedDescription))")); return }
        // "hazır" bildirimi göndermeyen sürücülerde kısa bir beklemeden sonra devam edilir
        sure(10) { [weak self] in self?.birimSec() }
    }

    func deviceDidBecomeReady(_ device: ICDevice) { birimSec() }

    private func birimSec() {
        guard asama == .acilis else { return }
        asama = .secim
        let turler = cihaz.availableFunctionalUnitTypes.map { $0.uintValue }
        if turler.contains(ICScannerFunctionalUnitType.documentFeeder.rawValue) { istenen = .documentFeeder }
        else if turler.contains(ICScannerFunctionalUnitType.flatbed.rawValue) { istenen = .flatbed }
        else { kapat(KopruHatasi("Bu cihazda desteklenen bir besleyici ya da tarama camı bulunamadı.")); return }
        sure(10) { [weak self] in // zaten seçili birim için bildirim gelmeyebilir
            guard let self else { return }
            if self.cihaz.selectedFunctionalUnit.type == self.istenen { self.secildi(self.cihaz.selectedFunctionalUnit) }
            else { self.kapat(KopruHatasi("Tarayıcının besleyicisi seçilemedi. Cihazı kapatıp açın.")) }
        }
        cihaz.requestSelect(istenen)
    }

    func scannerDevice(_ scanner: ICScannerDevice, didSelect functionalUnit: ICScannerFunctionalUnit, error: Error?) {
        guard asama == .secim else { return }
        if let error { kapat(KopruHatasi("Tarayıcının besleyicisi seçilemedi. (\(error.localizedDescription))")); return }
        if functionalUnit.type == istenen { secildi(functionalUnit) } // açılıştaki varsayılan birimin bildirimi atlanır
    }

    private func secildi(_ b: ICScannerFunctionalUnit) {
        guard asama == .secim else { return }
        asama = .is_
        birimHazir?(b, self)
    }

    func tara(_ b: ICScannerFunctionalUnit, _ a: TaramaAyari) {
        b.pixelDataType = a.renkli ? .RGB : .gray
        if b.supportedBitDepths.contains(Int(ICScannerBitDepth.depth8Bits.rawValue)) { b.bitDepth = .depth8Bits }
        // istenen çözünürlük yoksa bir üstü, o da yoksa en yükseği
        let cozunurluk = b.supportedResolutions
        if cozunurluk.contains(a.dpi) || cozunurluk.isEmpty { b.resolution = a.dpi }
        else if let r = cozunurluk.integerGreaterThan(a.dpi) ?? cozunurluk.last { b.resolution = r }
        b.measurementUnit = .inches

        var alan = b.physicalSize
        let a4 = ICScannerDocumentType.typeA4
        if let f = b as? ICScannerFunctionalUnitDocumentFeeder {
            if f.supportedDocumentTypes.contains(Int(a4.rawValue)) {
                f.documentType = a4
                if f.documentSize.width > 0, f.documentSize.height > 0 { alan = f.documentSize }
            }
            if f.supportsDuplexScanning { f.duplexScanningEnabled = a.cift }
        } else if let f = b as? ICScannerFunctionalUnitFlatbed, f.supportedDocumentTypes.contains(Int(a4.rawValue)) {
            f.documentType = a4
            if f.documentSize.width > 0, f.documentSize.height > 0 { alan = f.documentSize }
        }
        // uzun kâğıt destekleyen besleyiciler boyu metrelerce bildirebilir
        if alan.width > 0, alan.height > 0 { b.scanArea = NSRect(x: 0, y: 0, width: alan.width, height: min(alan.height, 14)) }

        cihaz.transferMode = .memoryBased // dosyaya değil belleğe: diske kâğıt yazılmaz
        cihaz.maxMemoryBandSize = 1 << 20
        sure(1800) { [weak self] in
            self?.cihaz.cancelScan()
            self?.kapat(KopruHatasi("Tarama 30 dakikada bitmedi."))
        }
        cihaz.requestScan()
    }

    func scannerDevice(_ scanner: ICScannerDevice, didScanTo data: ICScannerBandData) {
        guard asama == .is_, let v = data.dataBuffer else { return }
        let p = Parca(genislik: data.fullImageWidth, yukseklik: data.fullImageHeight, satirBayt: data.bytesPerRow,
                      pikselBit: data.bitsPerPixel, bilesenBit: data.bitsPerComponent, bilesen: data.numComponents,
                      buyukUclu: data.isBigEndian, ilkSatir: data.dataStartRow, satirSayisi: data.dataNumRows, veri: Data(v))
        birlestirici.ekle(p).forEach { sayfaGeldi?($0) }
    }

    func scannerDevice(_ scanner: ICScannerDevice, didCompleteScanWithError error: Error?) {
        guard asama == .is_ else { return }
        if let error {
            _ = birlestirici.bitir() // yarım kalan kâğıt okunmaz, yeniden taranır
            let bos = (scanner.selectedFunctionalUnit as? ICScannerFunctionalUnitDocumentFeeder).map { !$0.documentLoaded } ?? false
            kapat(KopruHatasi(error.localizedDescription + (bos ? " Besleyicide kâğıt olduğunu kontrol edin." : "")))
            return
        }
        if let s = birlestirici.bitir() { sayfaGeldi?(s) }
        kapat(nil)
    }

    func device(_ device: ICDevice, didEncounterError error: Error?) {
        guard asama != .kapanis, asama != .bitti else { return }
        kapat(KopruHatasi("Tarayıcı hata verdi: " + (error?.localizedDescription ?? "bilinmeyen hata")))
    }

    func didRemove(_ device: ICDevice) {
        sonuc = asama == .kapanis ? sonuc : KopruHatasi("Tarayıcının bağlantısı kesildi.")
        tamamla()
    }

    func kapat(_ hata: Error?) {
        guard asama != .kapanis, asama != .bitti else { return }
        asama = .kapanis; sonuc = hata
        sure(5) { [weak self] in self?.tamamla() }
        cihaz.requestCloseSession()
    }

    func device(_ device: ICDevice, didCloseSessionWithError error: Error?) {
        if asama != .kapanis && asama != .bitti { sonuc = KopruHatasi("Tarayıcıyla bağlantı beklenmedik biçimde kapandı.") }
        tamamla()
    }

    private func tamamla() {
        guard asama != .bitti else { return }
        asama = .bitti; bekleyen?.cancel()
        if cihaz.delegate === self { cihaz.delegate = nil }
        let f = bitince; bitince = nil
        birimHazir = nil; sayfaGeldi = nil
        f?(sonuc)
        kendisi = nil
    }
}
