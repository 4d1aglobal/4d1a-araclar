import Foundation
import Glibc
// Yalnızca Linux ön denemesi: CryptoKit, Security ve görüntü işlevlerinin yerine geçer
enum SHA256 { static func hash(data: Data) -> [UInt8] { var h: UInt64 = 14695981039346656037; for b in data { h = (h ^ UInt64(b)) &* 1099511628211 }; return (0..<8).map { UInt8(truncatingIfNeeded: h >> ($0 * 8)) } } }
let kSecRandomDefault: Int? = nil; let errSecSuccess: Int32 = 0
func SecRandomCopyBytes(_ r: Int?, _ n: Int, _ b: UnsafeMutableRawPointer) -> Int32 { for i in 0..<n { b.storeBytes(of: UInt8.random(in: 0...255), toByteOffset: i, as: UInt8.self) }; return 0 }
func autoreleasepool<T>(_ f: () throws -> T) rethrows -> T { try f() }
struct CGImage { let s: HamSayfa }
enum Goruntu {
    static func resim(_ s: HamSayfa) -> CGImage? { s.yukseklik == 1169 ? CGImage(s: s) : nil }
    static func bosMu(_ r: CGImage) -> Bool { !r.s.veri.contains(20) }
    static func jpeg(_ r: CGImage, dpi: Int) -> Data? { Data([0xFF, 0xD8]) + Data(count: 100) + Data([0xFF, 0xD9]) }
}
