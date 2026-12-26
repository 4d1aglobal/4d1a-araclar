import Foundation
import Glibc
let surum = "0"
signal(SIGPIPE, SIG_IGN)
let anahtar = readLine() ?? ""
let s = Sunucu(port: 47115, tarayici: Tarayici(SahteArka()), eslesme: Eslesme(oturumAnahtari: anahtar.isEmpty ? nil : anahtar, sor: { _ in ProcessInfo.processInfo.environment["KOPRU_SINAMA_ESLESME"] != "hayir" }))
try s.baslat()
while true { sleep(100) }
