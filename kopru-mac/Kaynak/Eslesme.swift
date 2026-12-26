// Sayfa-köprü eşleştirmesi. Anahtarın kendisi değil SHA-256 özeti kullanıcının tercihlerinde tutulur
// (Windows köprüsündeki kayıt defteri kaydının karşılığı).
import CryptoKit
import Foundation
import Security

final class Eslesme {
    private static let ayar = "Eslesmeler"
    private let kilit = NSLock()
    /// Kullanıcıya "bu sayfa tarayıcınızı kullanabilsin mi?" diye sorar; yanıt gelene kadar bekler.
    private let sor: (String) -> Bool

    /// Kurulu programın bu oturum için verdiği anahtar; yalnızca programın kendi sayfasında geçer, diske yazılmaz.
    private let oturumAnahtari: String?

    init(oturumAnahtari: String? = nil, sor: @escaping (String) -> Bool) { self.oturumAnahtari = oturumAnahtari; self.sor = sor }

    private var kayitlar: [String: String] {
        UserDefaults.standard.dictionary(forKey: Self.ayar) as? [String: String] ?? [:]
    }

    func gecerli(_ kaynak: String, _ anahtar: String?) -> Bool {
        guard let anahtar, !anahtar.isEmpty, anahtar.utf8.count <= 128 else { return false }
        let ozet = Self.ozet(anahtar)
        if let oturumAnahtari, kaynak == Kaynaklar.program, Self.esit(ozet, Self.ozet(oturumAnahtari)) { return true }
        guard let kayitli = kayitlar[kaynak.lowercased()] else { return false }
        return Self.esit(ozet, kayitli)
    }

    /// Süresi içeriğe bağlı olmayan karşılaştırma.
    private static func esit(_ x: String, _ y: String) -> Bool {
        let a = Array(x.utf8), b = Array(y.utf8)
        guard a.count == b.count else { return false }
        return zip(a, b).reduce(UInt8(0)) { $0 | ($1.0 ^ $1.1) } == 0
    }

    /// Kullanıcı onaylarsa yeni anahtar üretip döndürür; aynı anda tek soru sorulur.
    func iste(_ kaynak: String) -> String? {
        kilit.lock(); defer { kilit.unlock() }
        guard sor(kaynak) else { return nil }
        var b = [UInt8](repeating: 0, count: 32)
        guard SecRandomCopyBytes(kSecRandomDefault, b.count, &b) == errSecSuccess else { return nil }
        let anahtar = Data(b).base64EncodedString()
            .replacingOccurrences(of: "=", with: "").replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
        var k = kayitlar
        k[kaynak.lowercased()] = Self.ozet(anahtar)
        UserDefaults.standard.set(k, forKey: Self.ayar)
        return anahtar
    }

    /// Bütün eşleşmeleri siler; sayfalar bir sonraki taramada yeniden izin ister.
    func sifirla() { UserDefaults.standard.removeObject(forKey: Self.ayar) }

    private static func ozet(_ s: String) -> String {
        SHA256.hash(data: Data(s.utf8)).map { String(format: "%02x", $0) }.joined()
    }
}
