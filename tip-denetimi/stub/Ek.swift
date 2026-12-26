import Foundation
// CryptoKit, Security ve görüntü işlevlerinin Linux'ta yalnızca tip denetimi için karşılıkları
enum SHA256 { static func hash(data: Data) -> [UInt8] { [] } }
let kSecRandomDefault: Int? = nil; let errSecSuccess: Int32 = 0
func SecRandomCopyBytes(_ r: Int?, _ n: Int, _ b: UnsafeMutableRawPointer) -> Int32 { 0 }
func autoreleasepool<T>(_ f: () throws -> T) rethrows -> T { try f() }
struct CGImage {}
enum Goruntu { static func resim(_ s: HamSayfa) -> CGImage? { nil }; static func bosMu(_ r: CGImage) -> Bool { false }; static func jpeg(_ r: CGImage, dpi: Int) -> Data? { nil } }
