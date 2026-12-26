// Büyük yığın: işçilerde okuma, sıra, hata ayrımı, sonuç özeti ve liste çizimi.
import { test, expect, Page } from '@playwright/test';

const KEY = 'ABCDEEDCBAABCDEEDCBAABCDEEDCBAABCDEEDCBA';
const U = '/optik-okuma/kurum/';

/** Öğrencileri ve tek sınavı doğrudan depoya yazar, sayfayı Okuma sekmesinde açar. */
async function hazirla(page: Page, ogrenci: string[]) {
  await page.goto(U);
  await page.evaluate(async ([nos, key]: any) => {
    const D = await import('/optik-okuma/kurum/db.js' as any);
    await D.putMany('ogrenci', nos.map((no: string) => ({ no, ad: `Öğrenci ${no}`, sinif: '12-A' })));
    await D.put('sinav', { ad: 'Yığın', tarih: '2026-12-20', n: 40, choices: 5, penalty: 4, keyA: key, sections: [] });
  }, [ogrenci, KEY]);
  await page.goto('about:blank'); await page.goto(`${U}#okuma`);
  await expect(page.locator('#rd-exam')).not.toHaveValue('');
}
async function kagit(page: Page, no: string, seed: number, dbl?: number) {
  const b64 = await page.evaluate(async ([k, n, s, d]: any) => {
    const F = await import('/optik-okuma/form.js' as any);
    return F.sample(40, 5, k, s, { student: { name: `Öğrenci ${n}`, no: n, cls: '' }, dbl: d, rot: 0.5 }).canvas.toDataURL('image/png').split(',')[1];
  }, [KEY, no, seed, dbl] as any);
  return { name: `k-${no}-${seed}.png`, mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') };
}
/** Her sayfası bir öğrencinin kâğıdı olan PDF. */
async function yiginPdf(page: Page, nos: string[], name = 'yigin.pdf') {
  const pdf = await page.evaluate(async (l: any) => {
    const F = await import('/optik-okuma/form.js' as any), { loadScript } = await import('/assets/js/ba.js' as any); await loadScript('/vendor/pdf-lib@1.17.1/pdf-lib.min.js');
    const d = await (window as any).PDFLib.PDFDocument.create();
    for (const [i, no] of l.nos.entries()) { const c = F.sample(40, 5, l.key, 80 + i, { student: { name: no, no, cls: '' } }).canvas, im = await d.embedJpg(c.toDataURL('image/jpeg', 0.9)), p = d.addPage([595, 842]); p.drawImage(im, { x: 0, y: 0, width: 595, height: 842 }); }
    return Array.from(await d.save());
  }, { nos, key: KEY });
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(pdf as number[]) };
}
const sonuclar = (page: Page) => page.evaluate(async () => {
  const D = await import('/optik-okuma/kurum/db.js' as any);
  return (await D.all('sonuc')).map((r: any) => ({ no: r.no, answers: r.answers, kaynak: r.kaynak, gorsel: !!r.gorsel, geo: !!r.gorselGeo }));
});

test.describe('Optik Okuma: büyük yığın', () => {
  test('sayfalar aynı anda okunur ama taranma sırasıyla kaydedilir; bozuk dosya ötekileri durdurmaz', async ({ page }) => {
    const nos = Array.from({ length: 12 }, (_, i) => String(201 + i));
    await hazirla(page, nos);
    const files: any[] = [];
    for (const [i, no] of nos.entries()) files.push(await kagit(page, no, 60 + i, i % 4 === 0 ? 5 : undefined));
    files.splice(5, 0, { name: 'bozuk.png', mimeType: 'image/png', buffer: Buffer.from('resim değil') });
    files.push({ ...(await kagit(page, '203', 999)), name: 'son.png' }); // aynı numara, başka kâğıt; dosyalar ada göre sıralanır
    await page.locator('#rd-drop input[type=file]').setInputFiles(files);
    await expect(page.locator('#kp-status')).toContainText('sayfa okundu', { timeout: 40_000 });
    await expect(page.locator('#kp-error')).toContainText('"bozuk.png" açılamadı');
    await expect(page.locator('#rd-rows tr')).toHaveCount(13);
    for (const [i, no] of nos.entries()) await expect(page.locator('#rd-rows tr').nth(i)).toContainText(`Öğrenci ${no}`);
    await expect(page.locator('#rd-rows tr').nth(12)).toContainText('Numara çakışması');
    const s = await sonuclar(page);
    expect(s.map((r: any) => r.no)).toEqual(nos);
    expect(s.every((r: any) => r.gorsel && r.geo)).toBe(true);
  });

  test('çok sayfalı PDF: sayfa sırası korunur', async ({ page }) => {
    const nos = ['301', '302', '303', '304', '305', '306', '307'];
    await hazirla(page, nos);
    await page.locator('#rd-drop input[type=file]').setInputFiles(await yiginPdf(page, nos));
    await expect(page.locator('#kp-status')).toContainText('7 sayfa okundu', { timeout: 40_000 });
    for (const [i, no] of nos.entries()) { await expect(page.locator('#rd-rows tr').nth(i)).toContainText(`Öğrenci ${no}`); await expect(page.locator('#rd-rows tr').nth(i)).toContainText(`yigin.pdf · s.${i + 1}`); }
  });

  test('deneme hakkı PDF\'in ortasında biterse okunan sayfalar kalır, okunmayanlar söylenir', async ({ page }) => {
    test.setTimeout(120_000); // çok sayfalı PDF üretmek yavaş makinede uzun sürer
    const nos = ['401', '402', '403', '404', '405', '406'];
    await hazirla(page, nos);
    const pdf = await yiginPdf(page, nos), son = { ...(await kagit(page, '406', 7)), name: 'z-son.png' };
    await page.evaluate(() => localStorage.setItem('optik-deneme', '97')); await page.goto('about:blank'); await page.goto(`${U}#okuma`); // 3 kâğıt hakkı kaldı
    await expect(page.locator('#rd-exam')).not.toHaveValue('');
    await page.locator('#rd-drop input[type=file]').setInputFiles([pdf, son]);
    const hata = page.locator('#kp-error');
    await expect(hata).toContainText('Okunmayan 1 dosya: z-son.png ("Yığın")', { timeout: 40_000 });
    await expect(hata).toContainText('"yigin.pdf" dosyasının ilk 3 sayfası okundu, kalanı okunmadı.');
    expect((await hata.textContent())!.match(/ücretsiz deneme bitti/g)).toHaveLength(1);
    expect((await sonuclar(page)).map((r: any) => r.no)).toEqual(nos.slice(0, 3));
    await expect(page.locator('#rd-rows tr')).toHaveCount(3);
    expect(await page.evaluate(() => localStorage.getItem('optik-deneme'))).toBe('100');
  });

  test('PDF okunurken Durdur: okunan sayfalar sırasıyla kalır, yeniden okutunca çift kayıt olmaz', async ({ page }) => {
    test.setTimeout(120_000); // çok sayfalı PDF üretmek yavaş makinede uzun sürer
    const nos = Array.from({ length: 14 }, (_, i) => String(501 + i));
    await hazirla(page, nos);
    const pdf = await yiginPdf(page, nos), giris = page.locator('#rd-drop input[type=file]');
    await giris.setInputFiles(pdf);
    await expect(page.locator('#rd-rows tr').first()).toBeVisible({ timeout: 30_000 });
    await page.locator('#rd-stop').click();
    await expect(page.locator('#kp-status')).toContainText('Okuma durduruldu; "yigin.pdf" dosyasının kalanı okunmadı', { timeout: 30_000 });
    const ilk = (await sonuclar(page)).map((r: any) => r.no);
    expect(ilk.length).toBeGreaterThan(0); expect(ilk.length).toBeLessThan(14); expect(ilk).toEqual(nos.slice(0, ilk.length));
    await giris.setInputFiles(pdf);
    await expect(page.locator('#kp-status')).toContainText('14 sayfa okundu', { timeout: 40_000 });
    expect((await sonuclar(page)).map((r: any) => r.no).sort()).toEqual(nos);
  });

  test('işçide okunan sayfa ana ekranda okunanla birebir aynı', async ({ page }) => {
    await page.goto(U);
    const r = await page.evaluate(async (key) => {
      const F = await import('/optik-okuma/form.js' as any), K = await import('/optik-okuma/okuyucu.js' as any), H = await import('/optik-okuma/okuma-havuzu.js' as any);
      const asil = window.Worker; let kurulan = 0; (window as any).Worker = class extends asil { constructor(u: any, o: any) { super(u, o); kurulan++; } };
      const out: any[] = [];
      for (const o of [{ no: '4321', dbl: 3, faint: 7, erase: true, rot: 1.2, name: 'Ali' }, { rot: -1, student: { name: 'Karekodlu', no: '77', cls: '', qrm: await F.qrModules((await import('/optik-okuma/logic.js' as any)).qrText({ exam: 'abc123', no: '77' })) } }]) {
        const c = F.sample(40, 5, key, 5, o).canvas, sade = ({ img, name, kucuk, ...x }: any) => JSON.stringify(x);
        const a = await K.readCanvas(c, null), b = await H.readSheet(c, { enBuyuk: 1100 }), blob = await new Promise<Blob>((z) => c.toBlob(z, 'image/png')), d = await H.readSheet(blob);
        out.push({ ayni: sade(a) === sade(b) && sade(a) === sade(d), ok: b.ok, qr: b.qr && b.qr.no, ad: a.name.length > 100 && b.name.startsWith('data:image/png'), kucuk: b.kucuk && b.kucuk.type });
      }
      return { out, kurulan };
    }, KEY);
    expect(r.kurulan).toBeGreaterThan(0);
    expect(r.out).toEqual([{ ayni: true, ok: true, qr: null, ad: true, kucuk: 'image/jpeg' }, { ayni: true, ok: true, qr: '77', ad: true, kucuk: 'image/jpeg' }]);
  });

  test('işçi başlatılamayan tarayıcıda okuma ana ekranda sürer', async ({ page }) => {
    await page.addInitScript(() => { (window as any).Worker = class { constructor() { throw new Error('yok'); } }; });
    await hazirla(page, ['401', '402']);
    await page.locator('#rd-drop input[type=file]').setInputFiles([await kagit(page, '401', 1), await kagit(page, '402', 2)]);
    await expect(page.locator('#kp-status')).toContainText('2 sayfa okundu', { timeout: 30_000 });
    expect((await sonuclar(page)).map((r: any) => [r.no, r.gorsel])).toEqual([['401', true], ['402', true]]);
  });

  test('görüntüsüz sonuç özeti her yazmada, başka sekmede yapılan değişiklikte de depoyla aynı kalır', async ({ page, context }) => {
    await page.goto(U);
    const bak = () => page.evaluate(async () => {
      const D = await import('/optik-okuma/kurum/db.js' as any);
      const sade = (l: any[]) => JSON.stringify(l.map(({ gorsel, gorselGeo, ...r }) => r));
      const l = await D.byExamLight(1); return { ayni: sade(l) === sade(await D.byExam(1)), n: l.length, gorsel: l.some((r: any) => r.gorsel) };
    });
    const yap = (p: Page, f: string) => p.evaluate(async (g) => { const D = await import('/optik-okuma/kurum/db.js' as any); await new Function('D', `return (async () => { ${g} })()`)(D); }, f);
    await yap(page, "await D.putMany('sonuc', [1, 2, 3].map((i) => ({ sinavId: 1, no: String(i), answers: 'A', tarih: new Date().toISOString(), gorsel: new Blob(['x']) })))");
    expect(await bak()).toEqual({ ayni: true, n: 3, gorsel: false });
    await yap(page, "await D.put('sonuc', { sinavId: 1, no: '4', answers: 'B' }); const r = await D.get('sonuc', 2); r.no = '22'; await D.put('sonuc', r); await D.put('sonuc', { sinavId: 2, no: '9' })");
    expect(await bak()).toEqual({ ayni: true, n: 4, gorsel: false });
    await yap(page, "await D.del('sonuc', 1)");
    expect(await bak()).toEqual({ ayni: true, n: 3, gorsel: false });
    const oteki = await context.newPage(); await oteki.goto(U);
    await yap(oteki, "await D.del('sonuc', 3)");
    await expect.poll(bak).toEqual({ ayni: true, n: 2, gorsel: false });
    await yap(page, 'await D.deleteExam(1)');
    expect(await bak()).toEqual({ ayni: true, n: 0, gorsel: false });
  });

  test('çok sayıda eşleşmeyen kâğıtta öğrenci listesi açılırken dolar ve seçim kaydedilir', async ({ page }) => {
    await hazirla(page, ['501', '502']);
    const files: any[] = [];
    for (let i = 0; i < 22; i++) files.push(await kagit(page, String(900 + i), 200 + i));
    await page.locator('#rd-drop input[type=file]').setInputFiles(files);
    await expect(page.locator('#kp-status')).toContainText('22 sayfa okundu', { timeout: 45_000 });
    const sel = page.locator('#rd-rows tr').nth(21).locator('select');
    await sel.focus(); await expect(sel.locator('option')).toHaveCount(3);
    await sel.selectOption('501');
    await expect(page.locator('#rd-rows tr').nth(21)).toContainText('Öğrenci 501');
    await expect(page.locator('#rd-summary')).toContainText('21 kâğıt öğrenciyle eşleşmedi');
  });
});
