'use strict';
// Güncelleme denemesinin paketleme ayarı: üretim ayarının aynısı; yalnızca sertifika (makineye özel) ve adres (yerel) farklıdır.
const { build } = require('../../imza/surum-ayari');
const base = require('js-yaml').load(require('fs').readFileSync(require('path').join(__dirname, '../../electron-builder.yml'), 'utf8'));
const e = process.env;
const config = build(base, { ES_USERNAME: '-', ES_PASSWORD: '-', ES_TOTP_SECRET: '-', WIN_PUBLISHER_NAME: e.DENEME_YAYINCI }, 'win32');
config.win.signtoolOptions = { certificateSha1: e.DENEME_SHA1, signingHashAlgorithms: ['sha256'], publisherName: e.DENEME_YAYINCI };
config.publish.url = 'http://127.0.0.1:8123';
config.extraMetadata.version = e.DENEME_SURUM;
config.directories = { ...config.directories, output: e.DENEME_CIKTI };
module.exports = config;
