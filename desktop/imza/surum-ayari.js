'use strict';
// Sürüm hattının paketleme ayarı: ortak ayarın üstüne imza ve güncelleme bilgisini ekler.
// Kullanım: electron-builder --config imza/surum-ayari.js
// Güncelleme adresi kurulu programların içinde yazılı kalır: 4d1a-indir açık bir depodur, içinde yalnızca kurulum
// dosyaları durur; kaynak kod deposu gizli olsa da çalışır. Bu deponun adı ve masaustu-guncel sürümü değiştirilmez.
// Gizli değer yoksa imzasız paket çıkar; bir kısmı eksikse derleme durur (yarım imzalı sürüm çıkmasın).
const path = require('path');
const fs = require('fs');

const WIN_KEYS = ['ES_USERNAME', 'ES_PASSWORD', 'ES_TOTP_SECRET', 'WIN_PUBLISHER_NAME'];
const MAC_KEYS = ['CSC_LINK', 'CSC_KEY_PASSWORD', 'APPLE_API_KEY', 'APPLE_API_KEY_ID', 'APPLE_API_ISSUER'];

/** Hepsi doluysa true, hepsi boşsa false, karışıksa hata. */
function hasAll(keys, env = process.env) {
  const missing = keys.filter((k) => !env[k]);
  if (missing.length === 0) return true;
  if (missing.length === keys.length) return false;
  throw new Error('İmza bilgilerinin bir kısmı eksik: ' + missing.join(', '));
}

function build(base, env = process.env, platform = process.platform) {
  const signed = platform === 'win32' ? hasAll(WIN_KEYS, env) : platform === 'darwin' ? hasAll(MAC_KEYS, env) : false;
  const config = {
    ...base,
    extraMetadata: { ...base.extraMetadata, imzali: signed },
    forceCodeSigning: signed,
    // Dağıtılan program --inspect ile açılıp içinde kod çalıştırılamaz; PR derlemelerinde deneme için açıktır.
    electronFuses: { ...base.electronFuses, enableNodeCliInspectArguments: false },
    publish: {
      provider: 'generic',
      url: 'https://github.com/4d1aglobal/4d1a-indir/releases/download/masaustu-guncel',
      useMultipleRangeRequest: false,
    },
  };
  if (platform === 'win32') {
    config.win = signed
      ? { ...base.win, signExecutable: true, signtoolOptions: { sign: path.join(__dirname, 'windows-imzala.js'), signingHashAlgorithms: ['sha256'], publisherName: env.WIN_PUBLISHER_NAME } }
      : { ...base.win, signExecutable: false };
  }
  if (platform === 'darwin') {
    // İmzasız derleme "ad hoc" imzalanır; Apple işlemcili Mac'ler hiç imzası olmayan programı açmaz.
    config.mac = signed
      ? { ...base.mac, hardenedRuntime: true, notarize: true }
      : { ...base.mac, identity: '-', hardenedRuntime: false, notarize: false };
  }
  return config;
}

module.exports = () => build(loadBase());
module.exports.build = build;
module.exports.hasAll = hasAll;

function loadBase() {
  // js-yaml electron-builder ile gelir
  return require('js-yaml').load(fs.readFileSync(path.join(__dirname, '..', 'electron-builder.yml'), 'utf8'));
}
