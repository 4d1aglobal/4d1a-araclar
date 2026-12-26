import { test, expect, Page } from '@playwright/test';
import { join } from 'node:path';
import { trackExternalRequests } from './helpers';

// Tarayıcı ayarı denemesi. Kâğıtlar bilgisayarda üretilir; gerçek tarayıcı doğrulaması değildir.
const KEY = 'ABCDEEDCBAABCDEEDCBAABCDEEDCBAABCDEEDCBA';

/** 200 dpi örnek kâğıt; o.dpi, o.bw (1 bit), o.lut [çarpan, ek], o.rot, o.bos ile bozulur; o.pdf: PDF içinde. */
async function scan(page: Page, name: string, ...list: any[]) {
  const b64 = await page.evaluate(async ({ list, KEY, pdf }) => {
    const F = await import('/optik-okuma/form.js');
    const pages = list.map((o: any) => {
      const src = F.sample(40, 5, KEY, 77, { no: '101', name: 'Elif Kaya', rot: o.rot ?? 0.3, title: 'Deneme' }).canvas, dpi = o.dpi || 200;
      const c = F.makeCanvas(Math.round(8.268 * dpi), Math.round(11.693 * dpi)), x = c.getContext('2d', { willReadFrequently: true })!;
      x.fillStyle = '#f6f6f6'; x.fillRect(0, 0, c.width, c.height); if (!o.bos) x.drawImage(src, 0, 0, c.width, c.height);
      const d = x.getImageData(0, 0, c.width, c.height), [m, a] = o.lut || [1, 0];
      for (let i = 0; i < d.data.length; i++) if (i % 4 < 3) d.data[i] = o.bw ? (d.data[i] > 128 ? 255 : 0) : d.data[i] * m + a;
      x.putImageData(d, 0, 0); return c;
    });
    const blob: Blob = pdf ? await F.pagesPdf(pages, 0.9) : await new Promise((r) => pages[0].toBlob((b: Blob) => r(b), 'image/png'));
    const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
    return btoa(s);
  }, { list, KEY, pdf: name.endsWith('.pdf') });
  return { name, mimeType: name.endsWith('.pdf') ? 'application/pdf' : 'image/png', buffer: Buffer.from(b64, 'base64') };
}
async function open(page: Page) {
  await page.goto('/optik-okuma/kurum/');
  await page.evaluate(async (KEY) => {
    const DB = await import('/optik-okuma/kurum/db.js'); await DB.wipe();
    await DB.put('sinav', { ad: 'Deneme 1', tarih: '2026-12-26', sablon: 'serbest', n: 40, choices: 5, penalty: 4, booklet: false, books: 2, keyA: KEY, sections: [], kazanim: [] });
  }, KEY);
  await page.reload(); await page.locator('#tab-okuma').click(); await page.locator('#ta-box summary').click();
}
const row = (page: Page, id: string) => page.locator(`#ta-list li[data-id="${id}"]`);
async function run(page: Page, f: any) { await page.locator('#ta-file').setInputFiles(f); await expect(page.locator('#ta-pick')).toBeEnabled(); await expect(page.locator('#ta-out')).toBeVisible({ timeout: 30_000 }); }

test.describe('Tarayıcı ayarı denemesi', () => {
  test('uygun tarama, siyah beyaz, düşük çözünürlük, soluk, koyu ve eğik ayırt edilir; hiçbir şey kaydedilmez', async ({ page }) => {
    const external = trackExternalRequests(page);
    await open(page);
    await run(page, await scan(page, 'iyi.png', {}));
    await expect(page.locator('#ta-out')).toHaveAttribute('data-durum', 'tamam');
    await expect(row(page, 'dpi')).toContainText('200 dpi');
    await expect(page.locator('#ta-verdict')).toBeFocused();
    const cases: [any, string, string, string, string][] = [
      [{ bw: 1 }, 'kotu', 'renk', 'kotu', 'gri tonlama'],
      [{ dpi: 100 }, 'kotu', 'dpi', 'kotu', '200 dpi yapın'],
      [{ dpi: 150 }, 'dikkat', 'dpi', 'dikkat', 'biraz düşük'],
      [{ lut: [0.32, 168] }, 'kotu', 'ton', 'kotu', 'çok soluk'],
      [{ lut: [0.5, 0] }, 'dikkat', 'ton', 'dikkat', 'parlaklığı'],
      [{ rot: 3 }, 'dikkat', 'egim', 'dikkat', 'kılavuzlarını'],
    ];
    for (const [o, durum, id, d, text] of cases) {
      await run(page, await scan(page, 'k.png', o));
      await expect(page.locator('#ta-out'), JSON.stringify(o)).toHaveAttribute('data-durum', durum);
      await expect(row(page, id)).toHaveAttribute('data-d', d);
      await expect(row(page, id)).toContainText(text);
    }
    expect(await page.evaluate(async () => (await (await import('/optik-okuma/kurum/db.js')).all('sonuc')).length)).toBe(0);
    await expect(page.locator('#rd-rows tr')).toHaveCount(0);
    expect(external).toEqual([]);
  });

  test('PDF: özgün çözünürlük ölçülür, boş arka yüz ve sorunlu sayfa söylenir, çok sayfada durulur', async ({ page }) => {
    await open(page);
    await run(page, await scan(page, 'deste.pdf', {}, { bos: 1 }, { dpi: 100 }, { bos: 1 }, {}));
    await expect(page.locator('#ta-out')).toHaveAttribute('data-durum', 'kotu');
    await expect(row(page, 'dpi')).toContainText('100 dpi');
    await expect(row(page, 'dpi')).toContainText('(3. sayfa)');
    await expect(row(page, 'bos')).toContainText('(2, 4. sayfa)');
    await expect(page.locator('#ta-note')).toContainText('4 sayfaya bakıldı; denemede en çok 4 sayfa');
    await run(page, await scan(page, 'bw.pdf', { bw: 1, dpi: 300 }));
    await expect(row(page, 'renk')).toHaveAttribute('data-d', 'kotu');
  });

  test('okunamayan kâğıt ve bozuk dosya anlaşılır; 360 pikselde taşma yok', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page);
    await run(page, await scan(page, 'k.png', { rot: 9 }));
    await expect(row(page, 'okuma')).toContainText('Kâğıt okunamadı');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator('#ta-file').setInputFiles({ name: 'bozuk.pdf', mimeType: 'application/pdf', buffer: Buffer.from('bozuk') });
    await expect(page.locator('#kp-error')).toContainText('"bozuk.pdf" açılamadı');
    await expect(page.locator('#ta-out')).toBeHidden();
    await expect(page.locator('#ta-pick')).toBeEnabled();
  });

  test('yayınevi formu şablonuyla da ölçülür: eğiklik, siyah beyaz ve doğru form', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    await page.addScriptTag({ path: join(__dirname, 'optik-yayinevi-form.js') });
    const r = await page.evaluate(async (KEY) => {
      const S = await import('/optik-okuma/sablon-okuyucu.js'), U = await import('/optik-okuma/kurum/tarama-ayari-ui.js'), J = await import('/optik-okuma/kurum/tarama-ayari.js');
      const w = window as any, tpl = w.publisherTemplate(); tpl.id = 1;
      const b = w.makePublisherForm({}).canvas, bd = b.getContext('2d').getImageData(0, 0, b.width, b.height).data;
      tpl.imza = S.templateSignature(S.grayFromRgba(bd, b.width, b.height, tpl.kanal), b.width, b.height);
      const out: any[] = [];
      for (const o of [{ rot: 0.4 }, { rot: 2.6 }, { rot: 0.4, bw: 1 }] as any[]) {
        const c = w.makePublisherForm({ answers: KEY, no: '204517', booklet: 'A', seed: 3, rot: o.rot }).canvas, x = c.getContext('2d');
        if (o.bw) { const d = x.getImageData(0, 0, c.width, c.height); for (let i = 0; i < d.data.length; i++) if (i % 4 < 3) d.data[i] = d.data[i] > 128 ? 255 : 0; x.putImageData(d, 0, 0); }
        const f = new File([await new Promise<Blob>((res) => c.toBlob((q: Blob) => res(q), 'image/png'))], 'f.png', { type: 'image/png' });
        const { pages } = await U.tryFiles([f], { n: 40, choices: 5 }, tpl);
        out.push([pages[0].ok, Math.round(pages[0].egim * 5) / 5, J.judge(pages).bulgular.filter((q: any) => q.d === 'kotu' || q.id === 'egim').map((q: any) => `${q.id}:${q.d}`)]);
      }
      return out;
    }, KEY);
    expect(r[0]).toEqual([true, 0.4, ['egim:tamam']]);
    expect(r[1]).toEqual([true, 2.6, ['egim:dikkat']]);
    expect(r[2][2]).toContain('renk:kotu');
  });

  test('karar kuralları: soluk işaret, kompakt PDF, az işaret, anlaşılamayan renk', async ({ page }) => {
    await page.goto('/optik-okuma/');
    const r = await page.evaluate(async () => {
      const J = await import('/optik-okuma/kurum/tarama-ayari.js');
      const iyi = { ok: true, dpi: 200, ara: 0.1, sb: false, kontrast: 220, beyaz: 246, egim: 0.3, kayma: 0.2, isaretli: 36, soluk: 1 };
      const f = (o: any) => { const x = J.judge([{ ...iyi, ...o }]); return [x.durum, ...x.bulgular.filter((b: any) => b.d !== 'tamam').map((b: any) => b.id)]; };
      return [f({}), f({ isaretli: 20, soluk: 8 }), f({ kompakt: true, ara: null }), f({ isaretli: 1 }), f({ ara: null }), f({ kayma: 1.6 }), f({ dpi: 600 }), f({ vektor: true }), J.judge([{ bos: true }]).durum];
    });
    expect(r).toEqual([['tamam'], ['dikkat', 'isaret'], ['dikkat', 'renk'], ['dikkat', 'isaret'], ['dikkat', 'renk'], ['dikkat', 'kayma'], ['tamam', 'dpi'], ['dikkat', 'renk'], 'dikkat']);
  });
});
