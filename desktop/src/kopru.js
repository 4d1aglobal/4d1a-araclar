// Windows tarama köprüsünü (kopru/, C#) program açıkken arka planda çalıştırır. Köprüye o oturumluk bir anahtar verilir;
// anahtarı sayfa görmez, köprüye giden isteklere ana süreç ekler. Böylece kullanıcıya eşleştirme sorulmaz.
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { existsSync } = require('node:fs');
const path = require('node:path');
const { app } = require('electron');

let surec = null, anahtar = null;

function baslat() {
  if (process.platform !== 'win32' || surec) return;
  const exe = app.isPackaged ? path.join(process.resourcesPath, 'kopru', '4D1A-Tarama-Kopru.exe') : path.join(__dirname, '..', 'kopru-cikti', '4D1A-Tarama-Kopru.exe');
  if (!existsSync(exe)) return;
  const k = randomBytes(32).toString('base64url');
  // stdin açık tutulur: program kapanır ya da çökerse köprü bunu görüp kendini kapatır
  const p = spawn(exe, ['--uygulama'], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
  p.on('error', () => { if (surec === p) surec = anahtar = null; });
  // ayrı kurulmuş köprü zaten çalışıyorsa bizimki hemen kapanır; sayfa o köprüyle olağan yoldan eşleşir
  p.on('exit', () => { if (surec === p) surec = anahtar = null; });
  p.stdin.on('error', () => { /* köprü kapandı */ });
  p.stdin.write(`${k}\n`);
  surec = p; anahtar = k;
}
function durdur() { const p = surec; surec = anahtar = null; if (p) { p.stdin.end(); p.kill(); } }

module.exports = { baslat, durdur, anahtar: () => anahtar };
