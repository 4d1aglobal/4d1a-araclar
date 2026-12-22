// Taranmış dosyaları doğruluk sayfasına yükler, program raporunu (JSON) kaydeder. node oku.cjs rapor.json dosya...
const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const [out, ...files] = process.argv.slice(2), b = await chromium.launch(), p = await (await b.newContext({ acceptDownloads: true, viewport: { width: 1100, height: 1400 }, deviceScaleFactor: 2 })).newPage();
  p.on('pageerror', (e) => console.log('HATA', e.message));
  await p.goto(`http://localhost:${process.env.PORT||3100}/optik-okuma/dogruluk/`);
  await p.setInputFiles('#dt-drop input[type=file]', files);
  await p.waitForSelector('#dt-report:not([hidden])', { timeout: 590000 });
  console.log((await p.innerText('#dt-tiles')).replace(/\n+/g, ' ')); console.log(await p.innerText('#dt-verdict'));
  if (await p.evaluate(() => document.querySelector('#dt-tiles b').textContent !== '0')) {
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('#dt-json')]); await d.saveAs(out);
  } else console.log(await p.innerText('#dt-pages'));
  await p.locator('#dt-report').screenshot({ path: out.replace(/json$/, 'png') });
  await b.close();
})();
