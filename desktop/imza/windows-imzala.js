'use strict';
// Windows imza kancası: electron-builder her .exe için çağırır.
// Özel anahtar SSL.com eSigner'da durur; CodeSignTool yalnızca dosya özetini gönderir, dosyanın kendisini göndermez.
// Gizli değerler: ES_USERNAME, ES_PASSWORD, ES_CREDENTIAL_ID, ES_TOTP_SECRET. Araç klasörü: CODESIGNTOOL_DIR.
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

function findJava(dir) {
  // Araçla gelen Java'nın kök sertifika listesi eski, SSL.com sunucusunu tanımıyor; makinedeki güncel Java kullanılır.
  for (const home of [process.env.JAVA_HOME_17_X64, process.env.JAVA_HOME_21_X64, process.env.JAVA_HOME]) {
    if (home && fs.existsSync(path.join(home, 'bin', 'java.exe'))) return path.join(home, 'bin', 'java.exe');
  }
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name, 'bin', 'java.exe');
    if (fs.existsSync(p)) return p;
  }
  return 'java';
}

function findJar(dir) {
  const jars = fs.readdirSync(path.join(dir, 'jar')).filter((f) => /^code_sign_tool.*\.jar$/.test(f));
  if (jars.length !== 1) throw new Error('CodeSignTool jar dosyası bulunamadı: ' + dir);
  return path.join(dir, 'jar', jars[0]);
}

exports.sign = async function sign(configuration) {
  const { ES_USERNAME, ES_PASSWORD, ES_CREDENTIAL_ID, ES_TOTP_SECRET, CODESIGNTOOL_DIR } = process.env;
  const name = path.basename(configuration.path);
  if (!ES_USERNAME || !ES_PASSWORD || !ES_TOTP_SECRET || !CODESIGNTOOL_DIR) throw new Error('İmza bilgileri eksik: ' + name);

  // Araç çıktı klasörüne aynı adla yazar; dosya adında Türkçe harf ya da boşluk sorun çıkarmasın diye geçici sade ad kullanılır.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'imza-'));
  try {
    const input = path.join(tmp, 'girdi.exe');
    const outDir = path.join(tmp, 'cikti');
    fs.mkdirSync(outDir);
    fs.copyFileSync(configuration.path, input);
    const args = ['-jar', findJar(CODESIGNTOOL_DIR), 'sign',
      `-username=${ES_USERNAME}`, `-password=${ES_PASSWORD}`, `-totp_secret=${ES_TOTP_SECRET}`,
      `-input_file_path=${input}`, `-output_dir_path=${outDir}`];
    if (ES_CREDENTIAL_ID) args.push(`-credential_id=${ES_CREDENTIAL_ID}`);
    const output = path.join(outDir, 'girdi.exe');
    // Tek kullanımlık kod 30 saniyede bir değişir; art arda imzada aynı kod reddedilirse bir sonraki kod beklenir.
    for (let attempt = 1; ; attempt++) {
      const r = spawnSync(findJava(CODESIGNTOOL_DIR), args, { cwd: CODESIGNTOOL_DIR, encoding: 'utf8', timeout: 180000 });
      // Araç hata verse de 0 ile çıkabiliyor; ölçüt çıktı dosyasıdır.
      if (r.status === 0 && fs.existsSync(output)) break;
      const log = `${r.stdout || ''}${r.stderr || ''}${r.error ? r.error.message : ''}`.trim();
      if (attempt >= 3) throw new Error(`İmzalanamadı: ${name}\n${log}`);
      console.warn(`${name}: imza denemesi ${attempt} başarısız, 31 sn sonra yeniden. ${log}`);
      await new Promise((ok) => setTimeout(ok, 31000));
    }
    fs.copyFileSync(output, configuration.path);
    console.log('İmzalandı: ' + name);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};
