import { test, expect, Page } from '@playwright/test';
import { join } from 'node:path';
import { trackExternalRequests } from './helpers';

// Yayınevi formu şablonu: yapay olarak çizilmiş, pembe baskılı bir formla sınanır.
// Bunlar yapay taramalardır; gerçek kâğıt ve tarayıcı doğrulaması değildir.
const FORM_JS = join(__dirname, 'optik-yayinevi-form.js');
const KEY = 'ABCDEEDCBAABCDEEDCBAABCDE-DCBAABC*EEDCBA'; // 26. soru boş, 34. soru çift işaret
const CLEAN = KEY.replace('-', 'A').replace('*', 'C');

async function prep(page: Page) {
  await page.goto('/optik-okuma/kurum/');
  await page.addScriptTag({ path: FORM_JS });
}
async function png(page: Page, o: any) {
  const b64 = await page.evaluate((opts) => (window as any).makePublisherForm(opts).canvas.toDataURL('image/png').split(',')[1], o);
  return Buffer.from(b64, 'base64');
}
/** Kanvas üzerinde şablon pikseline tıklar (kaydırma alanının dışında kalsa da). */
async function clickAt(page: Page, x: number, y: number) {
  await page.evaluate(([px, py]) => {
    const c = document.getElementById('fm-canvas') as HTMLCanvasElement, r = c.getBoundingClientRect(), img = c.width / r.width;
    const tw = 1240, z = c.width / tw; // şablon resmi 1240 piksel genişlikte
    c.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + (px * z) / img, clientY: r.top + (py * z) / img }));
  }, [x, y]);
}

test.describe('Optik Okuma yayınevi formu şablonu', () => {
  test('şablonla okuma: düz, eğik, ölçekli ve ters taramada cevap, numara ve kitapçık doğru; yanlış form reddedilir', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await prep(page);
    const out = await page.evaluate(async (key) => {
      const S = await import('/optik-okuma/sablon-okuyucu.js');
      const R = await import('/optik-okuma/okuyucu.js');
      const F = await import('/optik-okuma/form.js');
      const w = window as any, tpl = w.publisherTemplate(); tpl.id = 1;
      const blank = w.makePublisherForm({}).canvas, bd = blank.getContext('2d').getImageData(0, 0, blank.width, blank.height).data;
      tpl.imza = S.templateSignature(S.grayFromRgba(bd, blank.width, blank.height, tpl.kanal), blank.width, blank.height);
      // tıklamanın yaslanması: biraz kaydırılmış tıklama yuvarlağın merkezine, işaret tıklaması karenin merkezine gelir
      const gg = S.grayFromRgba(bd, blank.width, blank.height, '');
      const sb = S.snapBubble(gg, blank.width, blank.height, 205, 776, 14), sm = S.snapMark(gg, blank.width, blank.height, 70, 52, 37);
      const res: any[] = [];
      const cases = [{}, { rot: 1.4, scale: 0.97, dx: 12, dy: -20 }, { rot: -1.8, scale: 1.02, dx: -10, dy: 14, outScale: 1.3 }, { rot: 180.6, dx: 6 }];
      for (const d of cases) {
        const f = w.makePublisherForm({ answers: key, no: '204517', booklet: 'B', name: 'Deneme Öğrenci', seed: 3, ...d, rot: (d as any).rot || 0.0001 });
        const s = await R.readTemplateCanvas(f.canvas, tpl);
        res.push(s.ok ? { ans: s.answers.map((a: any) => (a.pick === -2 ? '*' : a.pick < 0 ? '-' : 'ABCDE'[a.pick])).join(''), no: s.no, bk: s.booklet, name: !!s.name } : { err: s.error });
      }
      // gri kanal (pembe baskı silinmeden) da okunmalı
      const g2 = { ...tpl, kanal: '' }; const bd2 = S.grayFromRgba(bd, blank.width, blank.height, ''); g2.imza = S.templateSignature(bd2, blank.width, blank.height);
      const s2 = await R.readTemplateCanvas(w.makePublisherForm({ answers: key, no: '204517', booklet: 'A', seed: 9, rot: 0.7 }).canvas, g2);
      // 4D1A formu bu şablonla okunmaya çalışılırsa reddedilmeli
      const own = await R.readTemplateCanvas(F.sample(40, 5, 'ABCDE'.repeat(8), 4).canvas, tpl);
      return { res, gray: s2.ok ? s2.answers.map((a: any) => (a.pick === -2 ? '*' : a.pick < 0 ? '-' : 'ABCDE'[a.pick])).join('') + '|' + s2.booklet : s2.error, own: own.ok ? 'okundu' : own.error, sb, sm: sm && [sm.x, sm.y] };
    }, KEY);
    for (const r of out.res) expect(r).toEqual({ ans: KEY, no: '204517', bk: 'B', name: true });
    expect(out.gray).toBe(KEY + '|A');
    expect(out.own).toMatch(/benzemiyor|bulunamadı/);
    expect(Math.hypot(out.sb[0] - 200, out.sb[1] - 780)).toBeLessThan(1.5);
    expect(Math.hypot(out.sm[0] - 60, out.sm[1] - 60)).toBeLessThan(1);
    expect(errors).toEqual([]);
  });

  test('ince, açık gri basılı halkalarda tıklanan yuvarlağın merkezi bulunur', async ({ page }) => {
    // Gerçek bir yayınevi formunun 150 dpi taramasında halkalar 1 px kalınlığında ve açık griydi; orta eşikte kesik
    // kesik kaldığı için tıklanan nokta merkeze çekilmiyordu. Burada aynı görünüm yapay olarak çizilir.
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const S = await import('/optik-okuma/sablon-okuyucu.js');
      const c = document.createElement('canvas'); c.width = 300; c.height = 120;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 300, 120);
      x.fillStyle = '#f0f0f0'; x.fillRect(0, 40, 300, 22); // satır gölgesi
      const ctrs = [[60.5, 51.5], [83.5, 51.5], [106.5, 51.5], [129.5, 51.5]];
      ctrs.forEach(([cx, cy], k) => {
        x.strokeStyle = '#9a9a9a'; x.lineWidth = 0.8; x.beginPath(); x.arc(cx, cy, 8.5, 0, 7); x.stroke();
        x.fillStyle = '#a8a8a8'; x.font = '10px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('ABCD'[k], cx, cy + 0.5);
      });
      const g = S.grayFromRgba(x.getImageData(0, 0, 300, 120).data, 300, 120, '');
      return ctrs.map(([cx, cy]) => { const p = S.snapBubble(g, 300, 120, cx + 4, cy - 3, 300 * 0.011 * 4); return Math.hypot(p[0] - cx, p[1] - cy); });
    });
    for (const d of r) expect(d).toBeLessThan(1.2);
  });

  test('panelde form tanıtılır, denenir, sınava bağlanır ve kâğıtlar öğrencilere yazılır', async ({ page }) => {
    const external = trackExternalRequests(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await prep(page);
    // öğrenciler
    const csv = 'No;Ad Soyad;Sınıf\n204517;Elif Kaya;12-A\n300112;Mert Yıldız;12-A\n';
    await page.locator('#st-file').setInputFiles({ name: 'liste.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await expect(page.locator('#st-rows tr')).toHaveCount(2);

    // boş formu yükle
    await page.locator('#tab-form').click();
    await expect(page.locator('#fm-rows')).toContainText('Henüz form tanıtılmadı');
    await page.locator('#fm-file').setInputFiles({ name: 'yayin-formu.png', mimeType: 'image/png', buffer: await png(page, {}) });
    await expect(page.locator('#fm-editor')).toBeVisible();
    await expect(page.locator('#fm-step')).toContainText('dolu siyah kareleri');
    // klavye: imleç ortada, Enter'da işaret yok uyarısı
    await page.locator('#fm-canvas').focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(page.locator('#fm-step')).toContainText('bulunamadı');
    // dört köşe işareti (biraz kaydırılmış tıklamalar)
    for (const [x, y] of [[64, 57], [1176, 63], [1183, 1690], [57, 1697]]) await clickAt(page, x, y);
    await expect(page.locator('#fm-list')).toContainText('Hizalama işaretleri: 4');
    // cevap alanları
    await page.locator('#fm-modes [data-mode=cevap]').click();
    await page.locator('#fm-adet').fill('20');
    await expect(page.locator('#fm-step')).toContainText('1/3: 1. sorunun A şıkkının');
    // çift tıklama iki adımı aynı yuvarlağa bağlamaz
    await clickAt(page, 201, 781); await clickAt(page, 201, 781);
    await expect(page.locator('#fm-step')).toContainText('zaten seçildi. 2/3');
    for (const [x, y] of [[351, 779], [199, 1541]]) await clickAt(page, x, y);
    await expect(page.locator('#fm-bas')).toHaveValue('21');
    await expect(page.locator('#fm-step')).toContainText('21. sorunun A');
    for (const [x, y] of [[651, 779], [803, 781], [650, 1539]]) await clickAt(page, x, y);
    await expect(page.locator('#fm-list')).toContainText('Cevap alanı: 21–40. sorular, 5 şık');
    // numara, kitapçık, ad kutusu
    await page.locator('#fm-modes [data-mode=numara]').click();
    for (const [x, y] of [[800, 321], [990, 319], [801, 644]]) await clickAt(page, x, y);
    await page.locator('#fm-modes [data-mode=kitapcik]').click();
    for (const [x, y] of [[900, 201], [960, 199]]) await clickAt(page, x, y);
    await page.locator('#fm-modes [data-mode=ad]').click();
    for (const [x, y] of [[150, 150], [710, 240]]) await clickAt(page, x, y);
    await expect(page.locator('#fm-problems')).toContainText('Şablon hazır: 40 soru');
    await page.locator('#fm-ad').fill('Deneme Yayın 40');
    await page.locator('#fm-kirmizi').check();
    // dene
    await page.locator('#fm-test').setInputFiles({ name: 'dolu.png', mimeType: 'image/png', buffer: await png(page, { answers: KEY, no: '204517', booklet: 'B', seed: 5, rot: 1.1, dx: 8 }) });
    await expect(page.locator('#fm-test-info')).toContainText('40 sorudan 38 işaretli, 1 kontrol gerektiren, numara 204517, kitapçık B');
    await page.locator('#fm-back').click();
    await page.locator('#fm-save').click();
    await expect(page.locator('#kp-status')).toContainText('"Deneme Yayın 40" form şablonu kaydedildi');
    await expect(page.locator('#fm-rows tr')).toHaveCount(1);
    await expect(page.locator('#fm-rows')).toContainText('4 işaret, numara, kitapçık, ad kutusu');

    // sınav: formu seç
    await page.locator('#tab-sinav').click();
    await page.locator('#ex-new').click();
    await page.locator('#ex-ad').fill('Yayın denemesi');
    await page.locator('#ex-formid').selectOption({ label: 'Deneme Yayın 40' });
    await expect(page.locator('#ex-form-note')).toContainText('"Deneme Yayın 40" formuyla okunur (40 soru, 5 şık, kitapçık A/B)');
    await expect(page.locator('#ex-form-own')).toBeHidden();
    await expect(page.locator('#ex-booklet')).toBeChecked();
    await page.locator('#ex-n').fill('40');
    await page.locator('#ex-keyA').fill(CLEAN);
    await page.locator('#ex-keyB').fill(CLEAN);
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('"Yayın denemesi" kaydedildi');
    // form kullanılırken silinemez
    await page.locator('#tab-form').click();
    await page.locator('#fm-rows button', { hasText: 'Sil' }).click();
    await expect(page.locator('#kp-error')).toContainText('sınavında kullanılıyor');

    // okuma
    await page.locator('#tab-okuma').click();
    const files = [
      { name: 'a.png', mimeType: 'image/png', buffer: await png(page, { answers: KEY, no: '204517', booklet: 'B', seed: 11, rot: -0.9, dy: 10 }) },
      { name: 'b.png', mimeType: 'image/png', buffer: await png(page, { answers: CLEAN, no: '300112', booklet: 'A', seed: 12, rot: 180.5 }) },
    ];
    await page.locator('#rd-drop input[type=file]').setInputFiles(files);
    await expect(page.locator('#rd-rows tr')).toHaveCount(2, { timeout: 30_000 });
    await expect(page.locator('#rd-rows tr').nth(0)).toContainText('Elif Kaya');
    await expect(page.locator('#rd-rows tr').nth(0)).toContainText('1 soru kontrol');
    await expect(page.locator('#rd-rows tr').nth(1)).toContainText('Mert Yıldız');
    await expect(page.locator('#rd-rows tr').nth(0).locator('img')).toBeVisible();
    // kontrol kuyruğu yayınevi formunun satırını gösterir
    await page.locator('#rd-review').click();
    await expect(page.locator('#rd-rv-info')).toContainText('34. soru · çift işaret');
    const shown = await page.locator('#rd-rv-canvas').evaluate((c: HTMLCanvasElement) => c.width > 0 && c.height > 20);
    expect(shown).toBe(true);
    await page.keyboard.press('c');
    await expect(page.locator('#rd-rv-info')).toContainText('Kuyruk boş');
    await page.keyboard.press('Escape');
    // kamera yalnızca 4D1A formunda
    await page.locator('#rd-camera').click();
    await expect(page.locator('#kp-error')).toContainText('yalnızca 4D1A formunda');

    // sonuçlar
    await page.locator('#tab-sonuc').click();
    await expect(page.locator('#rs-rows tr')).toHaveCount(2);
    await expect(page.locator('#rs-rows tr').first()).toContainText('Mert Yıldız');
    await expect(page.locator('#rs-rows tr').first()).toContainText('40,00');
    await expect(page.locator('#rs-rows tr').nth(1)).toContainText('Elif Kaya');
    await expect(page.locator('#rs-rows tr').nth(1)).toContainText('39,00');
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });
});
