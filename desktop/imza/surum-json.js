'use strict';
// İndirme sayfasının okuduğu surum.json'u üretir. Kullanım: node surum-json.js <dosya klasörü> <etiket> <depo>
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function build(dir, tag, repo, date = new Date()) {
  const names = fs.readdirSync(dir);
  const entry = (re) => {
    const found = names.filter((n) => re.test(n));
    if (found.length !== 1) throw new Error(`Tek dosya beklenirken ${found.length} bulundu: ${re}`);
    const data = fs.readFileSync(path.join(dir, found[0]));
    return {
      url: `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(found[0])}`,
      boyut: data.length,
      sha256: crypto.createHash('sha256').update(data).digest('hex'),
    };
  };
  const signed = (os) => fs.readFileSync(path.join(dir, `imza-durumu-${os}.txt`), 'utf8').includes(`${os === 'windows' ? 'Windows' : 'Mac'}: imzalı`);
  return {
    surum: tag.replace(/^masaustu-v/, ''),
    tarih: date.toISOString().slice(0, 10),
    imzali: { windows: signed('windows'), mac: signed('mac') },
    dosyalar: { windows: entry(/\.exe$/), macArm: entry(/arm64.*\.dmg$/), macIntel: entry(/x64.*\.dmg$/) },
  };
}

module.exports = { build };
if (require.main === module) {
  const [dir, tag, repo] = process.argv.slice(2);
  fs.writeFileSync(path.join(dir, 'surum.json'), JSON.stringify(build(dir, tag, repo), null, 2) + '\n');
}
