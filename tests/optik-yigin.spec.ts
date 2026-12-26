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

  test('tek sınav sayfası: sayfalar aynı anda okunur, sıra ve hata iletileri korunur, kısa numara söylenir', async ({ page }) => {
    await page.goto('/optik-okuma/');
    const nos = ['2001', '2002', '2003', '2004', '2005', '2006', '200'], pdf = await yiginPdf(page, nos), k = await kagit(page, '2008', 90);
    const isciler: string[] = []; page.on('worker', (w) => isciler.push(w.url()));
    await page.locator('#drop input[type=file]').setInputFiles([pdf, { name: 'bozuk.png', mimeType: 'image/png', buffer: Buffer.from('resim değil') }, k]);
    await expect(page.locator('#status')).toContainText('8 sayfa okundu.', { timeout: 40_000 });
    await expect(page.locator('#error')).toContainText('"bozuk.png" açılamadı');
    for (const [i, no] of [...nos, '2008'].entries()) await expect(page.locator('#rows tr').nth(i).locator('td').nth(3)).toHaveText(no);
    await expect(page.locator('#queue-warn')).toContainText('1 kâğıtta numara ötekilerden kısa: 200.');
    await expect(page.locator('#rows tr').first().locator('img')).toBeVisible();
    expect(isciler.some((u) => u.includes('okuma-iscisi.js'))).toBe(true);
  });

  test('iki sekme: birinde yapılan değişiklik ötekinde kendiliğinden görünür; okuma ve yazı sürerken beklenir', async ({ page, context }) => {
    await hazirla(page, ['801', '802']);
    const b = await context.newPage(); await b.goto(`${U}#sonuc`);
    await expect(b.locator('#rs-exam')).not.toHaveValue(''); await expect(b.locator('#rs-rows')).not.toContainText('Öğrenci 801');
    await b.evaluate(() => { (window as any).yenile = 0; window.addEventListener('kp-reload', () => { (window as any).yenile++; }); });
    await page.evaluate(() => { (window as any).yenile = 0; window.addEventListener('kp-reload', () => { (window as any).yenile++; }); });
    await page.locator('#rd-drop input[type=file]').setInputFiles([await kagit(page, '801', 71), await kagit(page, '802', 72)]);
    await expect(b.locator('#rs-rows')).toContainText('Öğrenci 801'); await expect(b.locator('#rs-rows')).toContainText('Öğrenci 802');
    // öğrenci ekleme de yansır; yenileme kendisi yazma yapmaz, sekmeler birbirini durmadan yenilemez
    await page.evaluate(async () => { const D = await import('/optik-okuma/kurum/db.js' as any); await D.put('ogrenci', { no: '803', ad: 'Yeni Öğrenci', sinif: '12-A' }); });
    await expect(b.locator('#st-rows')).toContainText('Yeni Öğrenci');
    await b.waitForTimeout(3000);
    expect(await b.evaluate(() => (window as any).yenile)).toBeLessThanOrEqual(3);
    expect(await page.evaluate(() => (window as any).yenile)).toBe(0);
    // yazılmakta olan sınav formu silinmez
    await b.locator('#tab-sinav').click(); await b.locator('#ex-new').click(); await b.locator('#ex-ad').fill('Yarım form');
    await page.evaluate(async () => { const D = await import('/optik-okuma/kurum/db.js' as any); await D.put('ogrenci', { no: '804', ad: 'Sonraki Öğrenci', sinif: '12-A' }); });
    await expect(b.locator('#st-rows')).toContainText('Sonraki Öğrenci', { timeout: 15_000 });
    await expect(b.locator('#ex-ad')).toHaveValue('Yarım form');
    // bütün veriler silinince öteki sekmede okunmuş kâğıtlar da düşer, yeniden kaydedilmez
    await b.evaluate(async () => { const D = await import('/optik-okuma/kurum/db.js' as any); await D.wipe(); });
    await expect(page.locator('#rd-rows tr')).toHaveCount(0); await expect(page.locator('#kp-status')).toContainText('başka bir sekmede silindi');
    await expect(page.locator('#st-rows')).not.toContainText('Öğrenci 801');
  });

  test('çok soluk son hane: kısa hâli başka öğrencinin numarasıysa kâğıt kontrole düşer', async ({ page }) => {
    const oku = async (no: string, soluk: number) => {
      const b64 = await page.evaluate(async ([k, n, a]: any) => {
        const F = await import('/optik-okuma/form.js' as any), O = await import('/optik-okuma/logic.js' as any);
        const c = F.sample(40, 5, k, 44, { student: { name: 'Öğrenci', no: n.slice(0, -1), cls: '' }, rot: 0 }).canvas, x = c.getContext('2d');
        // son hane: zor seçilen çok açık gri işaret
        const s = O.readPage((() => { const d = x.getImageData(0, 0, c.width, c.height).data, g = new Uint8Array(c.width * c.height); for (let i = 0; i < g.length; i++) g[i] = d[i * 4]; return g; })(), c.width, c.height, { n: 40, choices: 5 });
        const b = O.digitBubble(n.length - 1, +n.slice(-1)), p = O.project(s.H, b[0], b[1]), q = O.project(s.H, b[0] + O.NO.r, b[1]);
        x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = `rgba(60,60,60,${a})`; x.beginPath(); x.arc(p[0], p[1], Math.hypot(q[0] - p[0], q[1] - p[1]), 0, 7); x.fill();
        return c.toDataURL('image/png').split(',')[1];
      }, [KEY, no, soluk] as any);
      return { name: `s-${no}.png`, mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') };
    };
    await hazirla(page, ['105', '1057']);
    await page.locator('#rd-drop input[type=file]').setInputFiles(await oku('1057', 0.06));
    await expect(page.locator('#rd-rows tr')).toHaveCount(1);
    expect((await sonuclar(page)).map((r: any) => r.no.split('#')[0])).toEqual(['?105?']);
    await expect(page.locator('#rd-rows')).toContainText('105?');
    // iz yoksa kısa numara olduğu gibi kaydedilir
    await page.locator('#rd-drop input[type=file]').setInputFiles({ ...(await kagit(page, '105', 45)) });
    await expect.poll(async () => (await sonuclar(page)).some((r: any) => r.no === '105')).toBe(true);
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
