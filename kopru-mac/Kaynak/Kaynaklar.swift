// Köprüyü kullanabilecek sayfalar. İzinli adreslerin tek listesi budur; yeni bir adres yalnızca buraya eklenir.
// Listede olmak yetmez: her adres ayrıca kullanıcının onayıyla eşleşir (Eslesme.swift).
import Foundation

enum Kaynaklar {
    /// Kurulu 4D1A Optik Okuma programının sayfa adresi (desktop/); internetteki bir sayfa bu adresi taşıyamaz.
    static let program = "app://optik"
    static let izinli: Set<String> = [
        "https://araclar.4d1a.com", // yayındaki kurum paneli
        program,
    ]

    /// Geliştirme: defaults write com.4d1a.tarama-koprusu GelistiriciModu -bool true
    static var gelistiriciModu: Bool { UserDefaults.standard.bool(forKey: "GelistiriciModu") }

    static func izinliMi(_ kaynak: String) -> Bool {
        let k = kaynak.lowercased()
        if izinli.contains(k) { return true }
        return gelistiriciModu && k.range(of: #"^http://(localhost|127\.0\.0\.1)(:\d+)?$"#, options: .regularExpression) != nil
    }
}
