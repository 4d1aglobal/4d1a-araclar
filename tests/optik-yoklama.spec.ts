import { test, expect } from '@playwright/test';
import { trackExternalRequests } from './helpers';

test.describe('Optik Okuma yoklama formu', () => {
  test('satır kararı, karekod ve devamsızlık özeti (saf işlevler)', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const Y = await import('/optik-okuma/kurum/yoklama.js');
      const recs = [
        { tarih: '2026-12-01', nos: ['1', '2'], durum: { 1: 'Y' }, okunan: [0] },
        { tarih: '2026-12-02', nos: ['1', '2'], durum: { 1: 'G', 2: 'I' }, okunan: [0] },
        { tarih: '2026-12-03', nos: ['1', '2'], durum: { 1: 'Y' }, okunan: [] }, // okunmamış: sayılmaz
        { tarih: '2026-12-04', nos: ['1'], durum: { 1: 'Y' }, okunan: [], elle: true },
      ];
      const s = Y.attendanceSummary(recs), s2 = Y.attendanceSummary(recs, '2026-12-02', '2026-12-03');
      return {
        d: [Y.decide([0, 0, 0]).st, Y.decide([0.6, 0, 0]).st, Y.decide([0, 0.5, 0.02]).st, Y.decide([0, 0, 0.2]), Y.decide([0.5, 0.5, 0]).st],
        q: [Y.parseQr(Y.qrText('ab12cd', 1)), Y.parseQr('4D1A-OK1|x|1'), Y.parseQr('4D1A-YK1|AB|1')],
        s1: s.get('1'), s2: s.get('2'), r2: s2.get('1'), b: Y.rowBubble(33, 2),
      };
    });
    expect(r.d.slice(0, 3)).toEqual(['V', 'Y', 'G']);
    expect(r.d[3]).toMatchObject({ st: 'I', supheli: true }); // silik işaret kontrol ister
    expect(r.d[4]).toBe('?');
    expect(r.q).toEqual([{ kod: 'ab12cd', page: 1 }, null, null]);
    expect(r.s1).toEqual({ ders: 3, Y: 2, G: 1, I: 0 });
    expect(r.s2).toEqual({ ders: 2, Y: 0, G: 0, I: 1 });
    expect(r.r2).toEqual({ ders: 1, Y: 0, G: 1, I: 0 });
    expect(r.b).toEqual([106 + 78, 54 + 7]); // 2. sütunun ikinci satırı, "İzin" yuvarlağı
  });

  test('form basılır, doldurulmuş tarama okunur, durum düzeltilir, Excel iner', async ({ page }) => {
    const external = trackExternalRequests(page);
    await page.goto('/optik-okuma/kurum/');
    await page.locator('#kg-hide').click();
    await page.locator('#st-file').setInputFiles({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('No;Ad Soyad;Sınıf;Veli Telefonu\n101;Ali Kaya;9-A;0532 111 22 33\n102;Zeynep Ak;9-A;\n103;Burak Kılıçdaroğlu Şahinbaşoğlu;9-A;\n104;Deniz Su;9-B;\n') });
    await expect(page.locator('#st-rows tr')).toHaveCount(4);
    const box = page.locator('#yk-box');
    await box.locator('summary').click();
    await box.locator('#yk-sinif').selectOption('9-A');
    await box.locator('#yk-tarih').fill('2026-12-15');
    await box.locator('#yk-ders').fill('Matematik etüdü');
    const [pdf] = await Promise.all([page.waitForEvent('download'), box.locator('#yk-pdf').click()]);
    expect(pdf.suggestedFilename()).toBe('yoklama-9-a-2026-12-15.pdf');
    await expect(page.locator('#yk-info')).toContainText('3 öğrencilik yoklama formu');
    await expect(box.locator('#yk-kayit')).toContainText('(okunmadı)');
    // doldurulmuş taramayı üret: Ali (1. satır) yok, Zeynep (3. satır) geç; sayfa 180° döndürülmüş taranmış gibi
    const png = await page.evaluate(async () => {
      const UI = await import('/optik-okuma/kurum/yoklama-ui.js'); const Y = await import('/optik-okuma/kurum/yoklama.js'); const DB = await import('/optik-okuma/kurum/db.js');
      const rec = (await DB.all('ayar')).find((x: any) => String(x.id).startsWith('yoklama:'));
      const ppm = 150 / 25.4, c = await UI.pageCanvas(rec, 0, ppm), x = c.getContext('2d')!;
      x.fillStyle = '#333';
      for (const [i, k] of [[0, 0], [2, 1]]) { const [bx, by] = Y.rowBubble(i, k); x.beginPath(); x.arc(bx * ppm, by * ppm, 1.9 * ppm, 0, Math.PI * 2); x.fill(); }
      const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const ox = o.getContext('2d')!;
      ox.translate(o.width, o.height); ox.rotate(Math.PI); ox.drawImage(c, 0, 0);
      return o.toDataURL('image/png').split(',')[1];
    });
    await box.locator('#yk-file').setInputFiles({ name: 'tarama.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await expect(page.locator('#yk-info')).toContainText('1 yoklama sayfası okundu');
    await expect(page.locator('#yk-ozet-kayit')).toHaveText('3 öğrenci: 1 yok, 1 geç, 0 izinli.');
    const rows = box.locator('#yk-rows tr');
    await expect(rows.nth(0).locator('select')).toHaveValue('Y'); // Ali
    await expect(rows.nth(1).locator('select')).toHaveValue('V'); // Burak
    await expect(rows.nth(2).locator('select')).toHaveValue('G'); // Zeynep
    await rows.nth(1).locator('select').selectOption('I');
    await expect(page.locator('#yk-ozet-kayit')).toHaveText('3 öğrenci: 1 yok, 1 geç, 1 izinli.');
    const [g] = await Promise.all([page.waitForEvent('download'), box.locator('#yk-gelmeyen').click()]);
    expect(g.suggestedFilename()).toBe('gelmeyenler-9-a-2026-12-15.xlsx');
    const [s] = await Promise.all([page.waitForEvent('download'), box.locator('#yk-ozet').click()]);
    expect(s.suggestedFilename()).toBe('devamsizlik-ozeti-9-a.xlsx');
    await expect(page.locator('#yk-info')).toContainText('3 öğrencinin devamsızlık özeti');
    await box.locator('#yk-sil').click(); await expect(box.locator('#yk-sil')).toHaveText('Silmek için tekrar basın');
    await box.locator('#yk-sil').click();
    await expect(box.locator('#yk-kayit-box')).toBeHidden();
    expect(external).toEqual([]);
  });
});
