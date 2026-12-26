// 4D1A Tarama Köprüsü (Mac): menü çubuğunda çalışır, 127.0.0.1:47115 adresinde küçük bir HTTP sunucusu açar.
// Yalnızca izinli ve kullanıcının bir kez onayladığı sayfalara yanıt verir. İnternete bağlanmaz; taranan sayfalar
// yalnızca bellekte tutulur. "--ana-surec <pid>" ile başlatılırsa o süreç kapanınca kendisi de kapanır.
import AppKit
import ServiceManagement

let surum = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
let kopruPort: UInt16 = 47115
let panelAdresi = URL(string: "https://araclar.4d1a.com/optik-okuma/kurum/")!

final class Uygulama: NSObject, NSApplicationDelegate {
    private var tarayici: Tarayici!
    private var eslesme: Eslesme!
    private var sunucu: Sunucu!
    private var simge: NSStatusItem?
    private var anaSurecGozcusu: DispatchSourceProcess?
    private let baslangicta = NSMenuItem(title: "Oturum açılışında başlat", action: #selector(acilisDegistir), keyEquivalent: "")

    private var anaSurec: pid_t? {
        let a = CommandLine.arguments
        guard let i = a.firstIndex(of: "--ana-surec"), i + 1 < a.count, let p = pid_t(a[i + 1]), p > 1 else { return nil }
        return p
    }

    func applicationDidFinishLaunching(_ n: Notification) {
        if let p = anaSurec {
            let g = DispatchSource.makeProcessSource(identifier: p, eventMask: .exit, queue: .main)
            g.setEventHandler { exit(0) }
            g.resume(); anaSurecGozcusu = g
            if kill(p, 0) != 0 && errno == ESRCH { exit(0) }
        }
        #if SINAMA
        let arka = SahteArka()
        eslesme = Eslesme(sor: { _ in ProcessInfo.processInfo.environment["KOPRU_SINAMA_ESLESME"] != "hayir" })
        #else
        let arka = IccArka()
        arka.baslat()
        eslesme = Eslesme(sor: Self.eslesmeSor)
        #endif
        tarayici = Tarayici(arka)
        sunucu = Sunucu(port: kopruPort, tarayici: tarayici, eslesme: eslesme)
        do { try sunucu.baslat() } catch {
            // köprünün başka bir kopyası çalışıyorsa programla açılan kopya sessizce çekilir
            let digeri = NSRunningApplication.runningApplications(withBundleIdentifier: Bundle.main.bundleIdentifier ?? "").contains { $0.processIdentifier != getpid() }
            if anaSurec == nil || !digeri {
                Self.uyari("4D1A Tarama Köprüsü", digeri ? "Köprü zaten çalışıyor (menü çubuğundaki tarayıcı simgesi)."
                    : "Köprü \(kopruPort) numaralı yerel bağlantı noktasını açamadı. Başka bir program kullanıyor olabilir.\n\n\(error.localizedDescription)")
            }
            exit(digeri ? 0 : 1)
        }
        menuKur()
    }

    private func menuKur() {
        let s = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        s.button?.image = NSImage(systemSymbolName: "scanner", accessibilityDescription: "4D1A Tarama Köprüsü")
        s.button?.toolTip = "4D1A Tarama Köprüsü"
        let m = NSMenu()
        let durum = NSMenuItem(title: "Çalışıyor · 127.0.0.1:\(kopruPort)", action: nil, keyEquivalent: "")
        m.addItem(durum); m.addItem(.separator())
        m.addItem(NSMenuItem(title: "Bağlı tarayıcıları göster", action: #selector(cihazlariGoster), keyEquivalent: ""))
        if anaSurec == nil { // programın içinden başlatıldıysa açılışı ve paneli program yönetir
            m.addItem(NSMenuItem(title: "Optik okuma kurum panelini aç", action: #selector(paneliAc), keyEquivalent: ""))
            baslangicta.state = SMAppService.mainApp.status == .enabled ? .on : .off
            m.addItem(baslangicta)
        }
        m.addItem(NSMenuItem(title: "Sayfa eşleşmelerini sıfırla", action: #selector(sifirla), keyEquivalent: ""))
        m.addItem(.separator())
        m.addItem(NSMenuItem(title: "Kapat", action: #selector(kapat), keyEquivalent: "q"))
        for i in m.items where i.action != nil { i.target = self }
        s.menu = m; simge = s
    }

    @objc private func cihazlariGoster() {
        let l = tarayici.cihazlar()
        Self.uyari("Bağlı tarayıcılar", l.isEmpty
            ? "Bağlı tarayıcı bulunamadı. Cihazın açık ve bağlı olduğunu kontrol edin. macOS'un Görüntü Yakalama uygulamasında da görünmüyorsa üreticinin Mac sürücüsünü kurun."
            : l.map { "• " + $0.ad }.joined(separator: "\n"))
    }
    @objc private func paneliAc() { NSWorkspace.shared.open(panelAdresi) }
    @objc private func acilisDegistir() {
        do { if baslangicta.state == .on { try SMAppService.mainApp.unregister() } else { try SMAppService.mainApp.register() } }
        catch { Self.uyari("4D1A Tarama Köprüsü", "Ayar değiştirilemedi: \(error.localizedDescription)") }
        baslangicta.state = SMAppService.mainApp.status == .enabled ? .on : .off
    }
    @objc private func sifirla() {
        eslesme.sifirla()
        Self.uyari("4D1A Tarama Köprüsü", "Eşleşmeler silindi. Sayfa bir sonraki taramada yeniden izin isteyecek.")
    }
    @objc private func kapat() { NSApp.terminate(nil) }

    private static func uyari(_ baslik: String, _ metin: String) {
        let a = NSAlert(); a.messageText = baslik; a.informativeText = metin
        NSApp.activate(ignoringOtherApps: true); a.runModal()
    }

    /// İstek iş parçacığından çağrılır; soru ana iş parçacığında açılır. Varsayılan (Enter) yanıt "Hayır"dır.
    private static func eslesmeSor(_ kaynak: String) -> Bool {
        let bekle = DispatchSemaphore(value: 0)
        var izin = false
        // ana kuyruğa değil çalışma döngüsüne verilir: soru açıkken süren tarama durmaz
        RunLoop.main.perform(inModes: [.common]) {
            let a = NSAlert()
            a.messageText = "4D1A Tarama Köprüsü · Eşleştirme"
            let kim = kaynak.lowercased().hasPrefix("app://") ? "4D1A Optik Okuma programı" : "\(kaynak) adresindeki sayfa"
            a.informativeText = "\(kim) bu bilgisayardaki tarayıcıyı kullanmak istiyor.\n\nBu isteği siz başlattıysanız Evet deyin. Taranan sayfalar yalnızca oraya, bilgisayarın içinden verilir."
            a.addButton(withTitle: "Hayır")
            a.addButton(withTitle: "Evet, izin ver")
            NSApp.activate(ignoringOtherApps: true)
            a.window.level = .floating
            izin = a.runModal() == .alertSecondButtonReturn
            bekle.signal()
        }
        CFRunLoopWakeUp(CFRunLoopGetMain())
        bekle.wait()
        return izin
    }
}

let uygulama = NSApplication.shared
let temsilci = Uygulama()
uygulama.delegate = temsilci
uygulama.setActivationPolicy(.accessory)
uygulama.run()
