import { test, expect, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { trackExternalRequests } from './helpers';

/**
 * Talimata göre "doldurulmuş" test formu üretir (yapay; gerçek kurşun kalem testinin yerini tutmaz).
 * bozuk: verilen sorunun işaretini yanlış şıkka koyar (sessiz hata yakalanıyor mu diye).
 */
async function filled(page: Page, kit: string, idx: number, n: number, bozuk?: number) {
  const b64 = await page.evaluate(async ({ kit, idx, n, bozuk }) => {
    const F = await import('/optik-okuma/form.js'), O = await import('/optik-okuma/logic.js'), D = await import('/optik-okuma/dogruluk/hesap.js');
    const p = D.plan(kit, idx, n, 5), ppm = 150 / 25.4, W = Math.round(O.PW * ppm), H = Math.round(O.PH * ppm), c = F.makeCanvas(W, H), x = c.getContext('2d')!;
    const st: any = { name: 'Doğruluk testi', cls: 'Kit ' + kit, no: '', qr: O.qrText({ exam: D.KIT_TAG + kit, no: String(idx) }) };
    st.qrm = await F.qrModules(st.qr);
    F.drawForm(x, n, 5, 'Doğruluk testi', ppm, { booklet: true, student: st });
    const R = F.rng(idx * 7 + 3), r0 = n > 100 ? 0.88 * 1.75 : 1.8;
    const mark = (b: number[], rad: number, al: number, half = false) => { x.fillStyle = `rgba(40,42,48,${al})`; x.beginPath(); if (half) x.arc(b[0] * ppm, b[1] * ppm, rad * ppm, Math.PI / 2, Math.PI * 1.5); else x.arc((b[0] + (R() - .5) * .4) * ppm, (b[1] + (R() - .5) * .4) * ppm, rad * ppm, 0, Math.PI * 2); x.fill(); };
    p.items.forEach((it: any, q: number) => {
      const pick = q === bozuk ? (it.pick + 1) % 5 : it.pick;
      if (it.kind === 'bos') return;
      if (it.kind === 'soluk') return mark(O.bubble(q, pick, n), r0, 0.3);
      if (it.kind === 'yarim') return mark(O.bubble(q, pick, n), r0, 0.85, true);
      if (it.kind === 'silinti') { mark(O.bubble(q, it.alt, n), r0, 0.06); return mark(O.bubble(q, pick, n), r0, 0.8); }
      if (it.kind === 'cift') { mark(O.bubble(q, it.pick, n), r0, 0.8); return mark(O.bubble(q, it.alt, n), r0, 0.8); }
      mark(O.bubble(q, pick, n), r0, 0.8);
    });
    for (let i = 0; i < 6; i++) mark(O.digitBubble(i, +p.no[i]), 1.6, 0.85);
    mark(O.bookletBubble(O.BOOKS.indexOf(p.booklet), 2), 1.9, 0.85);
    return c.toDataURL('image/png').split(',')[1];
  }, { kit, idx, n, bozuk });
  return Buffer.from(b64, 'base64');
}

test.describe('Optik Okuma doğruluk testi kiti', () => {
  test('kit formları ve talimatları iner; taranan formlar beklenenle karşılaştırılır, sessiz hata raporlanır', async ({ page }) => {
    const external = trackExternalRequests(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/optik-okuma/dogruluk/');
    await expect(page.locator('#dt-kit')).toHaveValue(/^[2-9A-HJ-NP-Z]{4}$/);
    await page.locator('#dt-kit').fill('K7M2');
    await page.locator('#dt-count').fill('3');
    const [f] = await Promise.all([page.waitForEvent('download'), page.locator('#dt-forms').click()]);
    expect(f.suggestedFilename()).toBe('dogruluk-testi-formlar-K7M2.pdf');
    expect(readFileSync((await f.path())!, 'latin1')).toMatch(/\/Count 3\b/);
    const [g] = await Promise.all([page.waitForEvent('download'), page.locator('#dt-guide').click()]);
    expect(g.suggestedFilename()).toBe('dogruluk-testi-talimatlar-K7M2.pdf');
    expect(readFileSync((await g.path())!, 'latin1')).toMatch(/\/Count 3\b/);
    // iki temiz kâğıt + birinde bilerek yanlış işaret
    const files = [
      { name: 't1.png', mimeType: 'image/png', buffer: await filled(page, 'K7M2', 1, 40) },
      { name: 't2.png', mimeType: 'image/png', buffer: await filled(page, 'K7M2', 2, 40) },
    ];
    const plan3 = await page.evaluate(async () => (await import('/optik-okuma/dogruluk/hesap.js')).plan('K7M2', 3, 40, 5));
    const wrongQ = plan3.items.findIndex((it: any) => it.kind === 'tek');
    files.push({ name: 't3.png', mimeType: 'image/png', buffer: await filled(page, 'K7M2', 3, 40, wrongQ) });
    files.push({ name: 'bos-sayfa.png', mimeType: 'image/png', buffer: Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 1100; const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, 800, 1100); return c.toDataURL('image/png').split(',')[1]; }), 'base64') });
    await page.locator('#dt-drop input[type=file]').setInputFiles(files);
    await expect(page.locator('#dt-report')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('#dt-pages tr')).toHaveCount(4);
    await expect(page.locator('#dt-tiles')).toContainText('Test kâğıdı3');
    await expect(page.locator('#dt-tiles')).toContainText('İşaret120');
    await expect(page.locator('#dt-tiles')).toContainText('Numara doğru3/3');
    await expect(page.locator('#dt-tiles')).toContainText('Kitapçık doğru3/3');
    await expect(page.locator('#dt-verdict')).toContainText('120 işaretin 1 tanesi sessizce yanlış okundu');
    await expect(page.locator('#dt-errors tr')).toHaveCount(1);
    await expect(page.locator('#dt-errors tr').first()).toContainText(`3${wrongQ + 1}Normal işaret`);
    await expect(page.locator('#dt-pages')).toContainText('Köşe işaretleri bulunamadı');
    const [j] = await Promise.all([page.waitForEvent('download'), page.locator('#dt-json').click()]);
    const rep = JSON.parse(readFileSync((await j.path())!, 'utf8'));
    expect(rep.ozet.tot.n).toBe(120);
    expect(rep.ozet.tot.hata).toBe(1);
    expect(rep.kagitlar).toHaveLength(3);
    expect(JSON.stringify(rep)).not.toContain('data:image');
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('plan kararlı ve karışık; değerlendirme kuralları (saf işlevler)', async ({ page }) => {
    await page.goto('/optik-okuma/dogruluk/');
    const r = await page.evaluate(async () => {
      const D = await import('/optik-okuma/dogruluk/hesap.js');
      const a = D.plan('K7M2', 1, 40, 5), b = D.plan('K7M2', 1, 40, 5), c = D.plan('K7M2', 2, 40, 5);
      const count: any = {}; for (const it of a.items) count[it.kind] = (count[it.kind] || 0) + 1;
      const J = (kind: string, pick: number, a2: any) => D.judge({ kind, pick, alt: -1 }, a2);
      return {
        same: JSON.stringify(a) === JSON.stringify(b), differ: JSON.stringify(a.items) !== JSON.stringify(c.items), count, no: a.no,
        j: [J('tek', 2, { pick: 2, st: 'ok' }), J('tek', 2, { pick: 3, st: 'ok' }), J('tek', 2, { pick: 3, st: 'supheli' }), J('tek', 2, { pick: -2, st: 'cift' }),
          J('bos', -1, { pick: -1, st: 'bos' }), J('bos', -1, { pick: 1, st: 'ok' }), J('cift', 1, { pick: -2, st: 'cift' }), J('cift', 1, { pick: 1, st: 'ok' }), J('soluk', 0, { pick: -1, st: 'bos' })],
        ins: [D.instruction({ kind: 'silinti', pick: 1, alt: 3 }), D.instruction({ kind: 'cift', pick: 4, alt: 0 }), D.instruction({ kind: 'bos', pick: -1, alt: -1 })],
      };
    });
    expect(r.same).toBe(true); expect(r.differ).toBe(true);
    expect(r.count).toEqual({ tek: 26, bos: 4, soluk: 3, yarim: 2, silinti: 3, cift: 2 });
    expect(r.no).toMatch(/^\d{6}$/);
    expect(r.j).toEqual(['dogru', 'hata', 'kuyruk', 'kuyruk', 'dogru', 'hata', 'dogru', 'hata', 'hata']);
    expect(r.ins).toEqual(['önce D, silgiyle silip B', 'A ve E · ikisini de', 'boş bırakın']);
  });
});
