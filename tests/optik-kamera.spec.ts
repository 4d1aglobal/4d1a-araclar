import { test, expect, chromium } from '@playwright/test';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';

const KEY = 'ABCDEEDCBAABCDEEDCBAABCDEEDCBAABCDEEDCBA';

/**
 * PNG'yi Chrome'un sahte kamerasına verilecek 1920×1080 Y4M videosuna çevirir: kâğıt gri bir masanın ortasında,
 * yüksekliğe sığacak biçimde küçültülür (telefonun 1080p görüntüsüne yakın çözünürlük). Aynı kare tekrarlanır.
 */
function y4m(png: Buffer, frames: number) {
  const im = PNG.sync.read(png), W = 1920, H = 1080, sc = (H * 0.94) / im.height, ox = Math.round((W - im.width * sc) / 2), oy = Math.round((H - im.height * sc) / 2);
  const Y = Buffer.alloc(W * H), U = Buffer.alloc(W * H / 4), V = Buffer.alloc(W * H / 4);
  const px = (x: number, y: number) => {
    const sx = Math.floor((x - ox) / sc), sy = Math.floor((y - oy) / sc);
    if (sx < 0 || sy < 0 || sx >= im.width || sy >= im.height) return [92, 88, 84];
    const i = (sy * im.width + sx) * 4; return [im.data[i], im.data[i + 1], im.data[i + 2]];
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [r, g, b] = px(x, y);
    Y[y * W + x] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    if (!(y & 1) && !(x & 1)) { const j = (y / 2) * (W / 2) + x / 2; U[j] = Math.round(128 - 0.169 * r - 0.331 * g + 0.5 * b); V[j] = Math.round(128 + 0.5 * r - 0.419 * g - 0.081 * b); }
  }
  const parts = [Buffer.from(`YUV4MPEG2 W${W} H${H} F5:1 Ip A1:1 C420jpeg\n`)];
  for (let f = 0; f < frames; f++) parts.push(Buffer.from('FRAME\n'), Y, U, V);
  return Buffer.concat(parts);
}

test.describe('Optik Okuma kamerayla okuma', () => {
  test('kâğıt kadrajda sabit durunca bir kez çekilir, öğrenciyle eşleşir; dış istek yok', async ({ page, baseURL }) => {
    test.setTimeout(120_000);
    // 1) örnek kâğıdı sayfanın kendi form.js'iyle üret
    await page.goto('/optik-okuma/kurum/');
    const b64 = await page.evaluate(async (key) => {
      const F = await import('/optik-okuma/form.js');
      return F.sample(40, 5, key, 33, { student: { name: 'Elif Kaya', no: '101', cls: '' }, rot: 1.2, scale: 0.9 }).canvas.toDataURL('image/png').split(',')[1];
    }, KEY);
    const dir = mkdtempSync(join(tmpdir(), 'kam-')), file = join(dir, 'kagit.y4m');
    writeFileSync(file, y4m(Buffer.from(b64, 'base64'), 4));
    // 2) sahte kamerayla ayrı tarayıcı
    const browser = await chromium.launch({
      ...(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {}),
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${file}`],
    });
    const ctx = await browser.newContext({ baseURL, permissions: ['camera'] });
    const p = await ctx.newPage();
    const ext: string[] = [], errors: string[] = [];
    p.on('request', (r) => { const u = new URL(r.url()); if (!['127.0.0.1', 'localhost'].includes(u.hostname) && u.protocol.startsWith('http')) ext.push(r.url()); });
    p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto('/optik-okuma/kurum/');
    await p.locator('#st-file').setInputFiles({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('No;Ad Soyad;Sınıf\n101;Elif Kaya;12-A\n') });
    await p.locator('#tab-sinav').click(); await p.locator('#ex-new').click();
    await p.locator('#ex-ad').fill('Kamera denemesi'); await p.locator('#ex-n').fill('40'); await p.locator('#ex-keyA').fill(KEY);
    await p.locator('#ex-form button[type=submit]').click();
    await p.locator('#tab-okuma').click();
    await p.locator('#rd-camera').click();
    await expect(p.locator('#rd-rows tr')).toHaveCount(1, { timeout: 30_000 });
    await expect(p.locator('#rd-rows tr').first()).toContainText('Kamera · 1');
    await expect(p.locator('#rd-rows tr').first()).toContainText('Elif Kaya');
    await expect(p.locator('#rd-camera-state')).toContainText('1 kâğıt okundu');
    // aynı kâğıt kadrajda kaldıkça yeniden çekilmez
    await p.waitForTimeout(2500);
    await expect(p.locator('#rd-rows tr')).toHaveCount(1);
    await p.locator('#rd-camera-stop').click();
    expect(ext).toEqual([]); expect(errors).toEqual([]);
    await browser.close();
  });

  test('netlik ve sabitlik ölçüleri (saf işlevler)', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const K = await import('/optik-okuma/kamera.js');
      const w = 200, h = 200, sharp = new Uint8Array(w * h), flat = new Uint8Array(w * h).fill(128);
      for (let i = 0; i < w * h; i++) sharp[i] = ((i % w) >> 3) & 1 ? 255 : 0;
      const a = [[0, 0], [100, 0], [100, 140], [0, 140]], b = a.map(([x, y]) => [x + 1, y + 1]), c = a.map(([x, y]) => [x + 30, y]);
      return { s: K.sharpness(sharp, w, h), f: K.sharpness(flat, w, h), st: K.steady(a, b, 1000), mv: K.steady(a, c, 1000), none: K.steady(null, a, 1000) };
    });
    expect(r.s).toBeGreaterThan(1000); expect(r.f).toBe(0);
    expect(r.st).toBe(true); expect(r.mv).toBe(false); expect(r.none).toBe(false);
  });
});
