// Doğruluk kitinin sayfasından test formlarını indirir ve doldurma planını (işaret yerleri dahil) dışa yazar.
// node formlar.cjs <çıktı klasörü> KIT:n:adet ...
const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const [out, ...kits] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch(), p = await (await b.newContext({ acceptDownloads: true })).newPage();
  await p.goto('http://localhost:3100/optik-okuma/dogruluk/');
  for (const k of kits) {
    const [kit, n, count] = k.split(':');
    await p.fill('#dt-kit', kit); await p.fill('#dt-count', count); await p.selectOption('#dt-n', n);
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 120000 }), p.click('#dt-forms')]);
    await d.saveAs(`${out}/${kit}.pdf`);
    const plans = await p.evaluate(async ({ kit, n, count }) => {
      const O = await import('/optik-okuma/logic.js'), D = await import('/optik-okuma/dogruluk/hesap.js'), r = [];
      for (let i = 1; i <= count; i++) { const q = D.plan(kit, i, n, 5);
        r.push({ ...q, r: O.geom(n).r, pos: q.items.map((_, j) => [0, 1, 2, 3, 4].map((c) => O.bubble(j, c, n))), noPos: [...q.no].map((c, j) => O.digitBubble(j, +c)), bkPos: O.bookletBubble(q.booklet === 'A' ? 0 : 1, 2) }); }
      return r; }, { kit, n: +n, count: +count });
    fs.writeFileSync(`${out}/${kit}.json`, JSON.stringify(plans)); console.log(kit, n, plans.length);
  }
  await b.close();
})();
