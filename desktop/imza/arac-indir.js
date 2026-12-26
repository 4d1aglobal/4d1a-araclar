'use strict';
// SSL.com CodeSignTool'u indirir, özetini doğrular ve yolunu CODESIGNTOOL_DIR olarak sonraki adımlara verir.
// IMZA_DENEME=1 ise araç SSL.com'un deneme sunucusuna bağlanır.
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const URL_ = 'https://github.com/SSLcom/CodeSignTool/releases/download/v1.3.0/CodeSignTool-v1.3.0-windows.zip';
const SHA256 = 'e22094505decbe622afe5b0c27abc618ed2ba179bd94f3450490352399d5ef2a';

(async () => {
  const dir = path.resolve(process.argv[2]);
  fs.mkdirSync(dir, { recursive: true });
  const res = await fetch(URL_);
  if (!res.ok) throw new Error(`İmza aracı indirilemedi: ${res.status}`);
  const data = Buffer.from(await res.arrayBuffer());
  const sum = crypto.createHash('sha256').update(data).digest('hex');
  if (sum !== SHA256) throw new Error(`İmza aracının özeti beklenenden farklı: ${sum}`);
  const zip = path.join(dir, 'arac.zip');
  fs.writeFileSync(zip, data);
  execFileSync('powershell', ['-NoProfile', '-Command', 'Expand-Archive -LiteralPath $env:ZIP -DestinationPath $env:HEDEF -Force'], { env: { ...process.env, ZIP: zip, HEDEF: dir }, stdio: 'inherit' });
  // Zip içindeki klasör adı sürüme göre değişebilir; jar klasörünü taşıyan dizin aranır.
  const root = [dir, ...fs.readdirSync(dir).map((n) => path.join(dir, n))].find((p) => fs.existsSync(path.join(p, 'jar')));
  if (!root) throw new Error('İmza aracı zip dosyasında jar klasörü yok');
  if (process.env.IMZA_DENEME === '1') {
    fs.writeFileSync(path.join(root, 'conf', 'code_sign_tool.properties'), [
      'CLIENT_ID=qOUeZCCzSqgA93acB3LYq6lBNjgZdiOxQc-KayC3UMw',
      'OAUTH2_ENDPOINT=https://oauth-sandbox.ssl.com/oauth2/token',
      'CSC_API_ENDPOINT=https://cs-try.ssl.com',
      'TSA_URL=http://ts.ssl.com',
      'TSA_LEGACY_URL=http://ts.ssl.com/legacy', ''].join('\n'));
  }
  fs.appendFileSync(process.env.GITHUB_ENV, `CODESIGNTOOL_DIR=${root}\n`);
  console.log('İmza aracı hazır: ' + root);
})().catch((e) => { console.error(e.message); process.exit(1); });
