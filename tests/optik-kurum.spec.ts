import { test, expect, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { trackExternalRequests } from './helpers';

const KEY = 'ABCDEEDCBAABCDEEDCBAABCDEEDCBAABCDEEDCBA'; // 40 soru

/** Sayfadaki form.js ile öğrenciye özel, doldurulmuş ve taranmış gibi görünen kâğıt (PNG). */
async function sheet(page: Page, o: any) {
  const b64 = await page.evaluate(async (opts) => {
    const F = await import('/optik-okuma/form.js');
    return F.sample(opts.n, 5, opts.key, opts.seed, opts).canvas.toDataURL('image/png').split(',')[1];
  }, o);
  return Buffer.from(b64, 'base64');
}

async function setupStudents(page: Page) {
  const csv = 'No;Ad Soyad;Sınıf;Veli Telefonu\n101;Elif Kaya;12-A;05321112233\n102;Mert Yıldız;12-A;\n203;Zeynep Arslan;12-B;\n';
  await page.locator('#st-file').setInputFiles({ name: 'liste.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.locator('#st-import-info')).toContainText('3 öğrenci eklendi');
  await expect(page.locator('#st-rows tr')).toHaveCount(3);
}
async function createExam(page: Page, name = 'Deneme 1', date = '2026-12-01') {
  await page.locator('#tab-sinav').click();
  await page.locator('#ex-new').click();
  await page.locator('#ex-ad').fill(name);
  await page.locator('#ex-tarih').fill(date);
  await page.locator('#ex-n').fill('40');
  await page.locator('#ex-penalty').selectOption('4');
  await page.locator('#ex-sections').fill('Türkçe 1-20\nMatematik 21-40');
  await page.locator('#ex-keyA').fill(KEY);
  await page.locator('#ex-more-kazanim summary').click();
  await page.locator('#ex-kazanim').fill('1-10: T.1 Paragraf\n11-20: T.2 Dil bilgisi\n21-40: M.1 Problemler');
  await expect(page.locator('#ex-kazanim-info')).toContainText('40 soruya kazanım atandı');
  await page.locator('#ex-form button[type=submit]').click();
  await expect(page.locator('#kp-status')).toContainText(`"${name}" kaydedildi`);
}

test.describe('Optik Okuma Kurum Paneli', () => {
  test('öğrenci listesi, sınav, kişiye özel form, okuma, sonuç, karne, veli bağlantısı ve analiz', async ({ page, context }) => {
    const external = trackExternalRequests(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/optik-okuma/kurum/');
    await setupStudents(page);
    await createExam(page);
    await expect(page.locator('#ex-rows tr')).toHaveCount(1);
    // kişiye özel formlar: 3 sayfa
    const [fd] = await Promise.all([page.waitForEvent('download'), page.locator('#ex-student-pdf').click()]);
    expect(readFileSync((await fd.path())!, 'latin1')).toMatch(/\/Count 3\b/);
    // okuma: 3 öğrenciye özel kâğıt + 1 kayıtsız numara
    await page.locator('#tab-okuma').click();
    const files = [];
    for (const [i, st] of [['101', 'Elif Kaya'], ['102', 'Mert Yıldız'], ['203', 'Zeynep Arslan'], ['999', 'Misafir']].entries()) {
      files.push({ name: `k${i}.png`, mimeType: 'image/png', buffer: await sheet(page, { n: 40, key: KEY, seed: 50 + i, rot: i % 2 ? -0.8 : 0.9, student: { name: st[1], no: st[0], cls: '' }, dbl: i === 0 ? 5 : undefined }) });
    }
    await page.locator('#rd-drop input[type=file]').setInputFiles(files);
    await expect(page.locator('#rd-rows tr')).toHaveCount(4, { timeout: 30_000 });
    await expect(page.locator('#rd-rows tr').nth(0)).toContainText('Elif Kaya');
    await expect(page.locator('#rd-rows tr').nth(0)).toContainText('1 soru kontrol');
    await expect(page.locator('#rd-summary')).toContainText('1 kâğıt öğrenciyle eşleşmedi');
    // kayıtsız numaralı kâğıdı elle öğrenciye bağlama yerine yok sayıyoruz; kuyruk: çift işaret geçersiz kalsın
    await page.locator('#rd-review').click();
    await expect(page.locator('#rd-rv-info')).toContainText('6. soru · çift işaret');
    await expect(page.locator('#rd-review-panel')).toHaveAttribute('aria-busy', 'false'); // soru çizilmeden karar alınmaz
    await page.keyboard.press('x');
    // kayıtsız numaralı kâğıt da kuyruğa girer; kayıtsız numarayla bırakılır
    await expect(page.locator('#rd-rv-info')).toContainText('öğrenci belirsiz: 999 numarası öğrenci listesinde yok');
    await page.getByRole('button', { name: 'Kayıtsız numarayla bırak' }).click();
    await expect(page.locator('#rd-rv-info')).toContainText('Kuyruk boş');
    await page.keyboard.press('Escape');
    // sonuçlar
    await page.locator('#tab-sonuc').click();
    await expect(page.locator('#rs-rows tr')).toHaveCount(4);
    await expect(page.locator('#rs-rows tr').first().locator('td').first()).toHaveText('1');
    await expect(page.locator('#rs-head')).toContainText('Türkçe');
    await page.locator('#rs-sinif').selectOption('12-A');
    await expect(page.locator('#rs-rows tr')).toHaveCount(2);
    const [xl] = await Promise.all([page.waitForEvent('download'), page.locator('#rs-xlsx').click()]);
    expect(xl.suggestedFilename()).toBe('sonuclar-deneme-1.xlsx');
    const [kr] = await Promise.all([page.waitForEvent('download'), page.locator('#rs-karne').click()]);
    const pdf = readFileSync((await kr.path())!, 'latin1');
    expect(pdf.startsWith('%PDF')).toBe(true);
    expect(pdf).toMatch(/\/Count 2\b/);
    // veli bağlantısı karne sayfasında açılır
    await page.locator('#rs-links').click();
    await expect(page.locator('#rs-links-rows tr')).toHaveCount(2);
    const href = await page.locator('#rs-links-rows tr').first().locator('a').first().getAttribute('href');
    expect(href).toContain('/optik-okuma/karne/#');
    const v = await context.newPage();
    const vext = trackExternalRequests(v);
    await v.goto(href!);
    await expect(v.locator('#kr-body')).toContainText('Öğrenci no');
    await expect(v.locator('#kr-body')).toContainText('Matematik');
    await expect(v.locator('.kr-ans span')).toHaveCount(40);
    expect(vext).toEqual([]);
    await v.close();
    // analiz
    await page.locator('#tab-analiz').click();
    await expect(page.locator('#an-avg-rows tr')).toHaveCount(4); // 12-A, 12-B, şubesiz (999 kayıtsız), kurum geneli
    await expect(page.locator('#an-item-rows tr')).toHaveCount(40);
    await expect(page.locator('#an-out-rows tr')).toHaveCount(3);
    await page.locator('#an-student').selectOption('101');
    await expect(page.locator('#an-progress svg')).toBeVisible();
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('cihazın DAT dosyası FMT tanımıyla içe alınır; yedek alınıp geri yüklenir', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/optik-okuma/kurum/');
    await setupStudents(page);
    await createExam(page, 'Cihaz denemesi');
    await page.locator('#tab-aktar').click();
    const line = (no: string, ad: string, bk: string, ans: string) => no.padStart(6, '0') + ad.padEnd(20) + bk + ans.padEnd(40);
    const dat = [line('101', 'ELIF KAYA', 'A', KEY), line('102', 'MERT YILDIZ', 'A', KEY.slice(0, 30)), line('305', 'YENI OGRENCI', 'A', 'A'.repeat(40))].join('\r\n');
    await page.locator('#im-fmt').setInputFiles({ name: 'form.fmt', mimeType: 'text/plain', buffer: Buffer.from('OGRENCI NO,1,6\nAD SOYAD,7,20\nKITAPCIK,27,1\nTURKCE,28,20\nMATEMATIK,48,20\n') });
    await expect(page.locator('#im-def')).toHaveValue(/OGRENCI NO 1 6/);
    await page.locator('#im-file').setInputFiles({ name: 'okuma.dat', mimeType: 'text/plain', buffer: Buffer.from(dat) });
    await expect(page.locator('#im-def-info')).toContainText('3 satır çözüldü');
    await expect(page.locator('#im-rows tr').first()).toContainText('101');
    await page.locator('#im-run').click();
    await expect(page.locator('#kp-status')).toContainText('3 sonuç "Cihaz denemesi" sınavına aktarıldı, 1 yeni öğrenci');
    // tahmin: alan tanımı dosyadan çıkarılır
    await page.locator('#im-guess').click();
    await expect(page.locator('#im-def')).toHaveValue(/Öğrenci no 1 6/);
    await page.locator('#tab-sonuc').click();
    await expect(page.locator('#rs-rows tr')).toHaveCount(3);
    await expect(page.locator('#rs-rows tr').first()).toContainText('Elif Kaya');
    await expect(page.locator('#rs-rows tr').first()).toContainText('40,00');
    // yedek → sil → geri yükle
    await page.locator('#tab-kurum').click();
    await page.locator('#ku-ad').fill('Örnek Kurs');
    await page.locator('#ku-form button[type=submit]').click();
    // parola penceresi: alanlar boş, Tamam → şifresiz yedek
    await page.locator('#ku-backup').click();
    const [bk] = await Promise.all([page.waitForEvent('download'), page.locator('dialog.kp-dialog button[type=submit]').click()]);
    const backup = readFileSync((await bk.path())!);
    await page.locator('#ku-wipe').click(); await page.locator('#ku-wipe-yes').click();
    await expect(page.locator('#kp-status')).toContainText('Bütün veriler silindi');
    await page.locator('#tab-ogrenci').click();
    await expect(page.locator('#st-rows tr')).toHaveCount(0);
    await page.locator('#tab-kurum').click();
    const onay = (d: { accept: () => Promise<void> }) => d.accept(); page.on('dialog', onay); // geri yükleme onayı ve "yedek indi mi" teyidi
    await page.locator('#ku-restore').setInputFiles({ name: 'yedek.json', mimeType: 'application/json', buffer: backup });
    // şu anki verinin ön yedeği: parolasız
    await Promise.all([page.waitForEvent('download'), page.locator('dialog.kp-dialog button[type=submit]').click()]);
    await expect(page.locator('#kp-status')).toContainText('Yedek geri yüklendi');
    page.off('dialog', onay);
    await expect(page.locator('#ku-ad')).toHaveValue('Örnek Kurs');
    await page.locator('#tab-ogrenci').click();
    await expect(page.locator('#st-rows tr')).toHaveCount(4);
    expect(errors).toEqual([]);
  });

  test('şablon, puan ve analiz hesapları (saf işlevler)', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const S = await import('/optik-okuma/kurum/sablon.js'), A = await import('/optik-okuma/kurum/analiz.js'), K = await import('/optik-okuma/kurum/karne.js'), T = await import('/optik-okuma/kurum/aktar.js');
      const P = await S.loadParams('tyt');
      const full = S.scoreOf('tyt', { turkce: 40, sosyal: 20, mat: 40, fen: 20 }, P), none = S.scoreOf('tyt', { turkce: 0.25, mat: 0 }, P);
      const lgs = S.scoreOf('lgs', { turkce: 20, inkilap: 10, din: 10, ingilizce: 10, mat: 20, fen: 20 }, await S.loadParams('lgs'));
      const rows = [5, 3, 3, 1].map((n, i) => ({ no: String(i), sinif: i < 2 ? 'A' : 'B', ev: { ok: true, net: n, puan: null, secs: [] } }));
      A.rank(rows, 'net');
      const kz = A.parseOutcomes('1-2: K1\n3: K2', 4);
      const enc = K.encodeReport({ a: 'Çağrı Öğüt', n: [1, 2] });
      const g = T.guessFields(['000101ELIF      A ABCDE', '000102MERT      B EDCBA']);
      const key = A.keyFromRows([['1', 'A'], ['2', 'c'], ['3', '']]);
      return { full, none, lgs, ranks: rows.map((x: any) => [x.sira, x.subeSira]), kz: kz.list, dec: K.decodeReport(enc), g, key, tpl: S.TEMPLATES.map((t: any) => [t.id, t.n, t.sections.length ? t.sections[t.sections.length - 1][2] : t.n]) };
    });
    expect(r.full).toBe(500);
    expect(r.none).toBeNull();
    expect(r.lgs).toBe(500);
    expect(r.ranks).toEqual([[1, 1], [2, 2], [2, 1], [4, 2]]);
    expect(r.kz).toEqual(['K1', 'K1', 'K2', '']);
    expect(r.dec).toEqual({ a: 'Çağrı Öğüt', n: [1, 2] });
    expect(r.key).toBe('AC-');
    expect(r.g.map((f: any) => [f.kind, f.start, f.len])).toEqual([['no', 1, 6], ['kitapcik', 17, 1], ['cevap', 19, 5]]);
    for (const [id, n, last] of r.tpl) expect(last, id).toBe(n); // ders aralıkları soru sayısıyla biter
  });

  test('tarama köprüsü: eşleştirme, cihaz seçimi, çift yüz ve sayfaların okunup köprüden silinmesi', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    await setupStudents(page);
    await createExam(page);
    const png = await sheet(page, { n: 40, key: KEY, seed: 7, student: { name: 'Elif Kaya', no: '101', cls: '' } });
    const log: string[] = []; let paired = false, yarim = false; let scanBody: any = null;
    await page.route('http://127.0.0.1:47115/**', async (route) => {
      const req = route.request(), url = new URL(req.url()), key = req.headers()['x-kopru-anahtar'];
      const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
      const json = (status: number, body: any) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      log.push(`${req.method()} ${url.pathname}`);
      const ok = paired && key === 'anahtar-1';
      if (url.pathname === '/durum') return json(200, ok ? { surum: '1.1.0', eslesik: true, cihazlar: [{ id: 'twain:fi-7160', ad: 'fi-7160', yol: 'twain' }, { id: 'wia:x', ad: 'MFP (WIA)', yol: 'wia' }] } : { surum: '1.1.0', eslesik: false });
      if (url.pathname === '/eslestir') { paired = true; return json(200, { anahtar: 'anahtar-1' }); }
      if (!ok) return json(401, { hata: 'Köprü bu sayfayla eşleşmemiş.' });
      if (url.pathname === '/yetenek') { const c = JSON.parse(req.postData() || '{}').cihaz; return json(200, c.startsWith('twain:') ? { besleyici: true, cift: true, bos: true } : { besleyici: true, cift: false, bos: false }); }
      if (url.pathname === '/tara') { scanBody = JSON.parse(req.postData() || '{}'); return json(200, { is: 'abcdef123456' }); }
      if (url.pathname === '/is/abcdef123456' && req.method() === 'GET') return json(200, { durum: 'bitti', sayfa: 1, hata: yarim ? 'Tarama 1. sayfadan sonra yarıda kaldı: kâğıt sıkıştı.' : null });
      if (url.pathname === '/is/abcdef123456/1') return route.fulfill({ status: 200, headers: cors, contentType: 'image/jpeg', body: png });
      if (url.pathname === '/is/abcdef123456' && req.method() === 'DELETE') return route.fulfill({ status: 204, headers: cors });
      return json(404, { hata: 'yok' });
    });
    await page.locator('#tab-okuma').click();
    await page.locator('#rd-bridge').click();
    await expect(page.locator('#rd-rows tr')).toHaveCount(1, { timeout: 30_000 });
    await expect(page.locator('#rd-rows tr').first()).toContainText('Elif Kaya');
    expect(log).toContain('POST /eslestir');
    expect(await page.evaluate(() => localStorage.getItem('optik-kopru-anahtar'))).toBe('anahtar-1');
    // TWAIN cihazı önce gelir; çift yüz ve boş sayfa atma görünür, ikisi de açık
    await expect(page.locator('#rd-device option')).toHaveCount(2);
    await expect(page.locator('#rd-duplex-box')).toBeVisible();
    expect(scanBody).toMatchObject({ cihaz: 'twain:fi-7160', dpi: 200, renk: 'gri', cift: true, bos: true });
    await expect.poll(() => log.includes('DELETE /is/abcdef123456')).toBe(true);
    // deste yarıda kalırsa alınan sayfalar okunur ama tarama tamamlanmış gibi gösterilmez
    yarim = true;
    await page.locator('#rd-bridge').click();
    await expect(page.locator('#kp-error')).toContainText('kalan kâğıtları yeniden tarayın', { timeout: 30_000 });
    // WIA cihazında çift yüz seçeneği gizlenir
    await page.locator('#rd-device').selectOption('wia:x');
    await expect(page.locator('#rd-duplex-box')).toBeHidden();
    await expect(page.locator('#rd-blank-box')).toBeHidden();
  });
});

test.describe('Optik Okuma karekodlu kişiye özel form', () => {
  test('karekod içeriği: sınav kodu ve numara, ad yok; yabancı metin reddedilir (saf işlevler)', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const O = await import('/optik-okuma/logic.js');
      const code = O.examCode('Deneme 1', '2026-12-01');
      const t = O.qrText({ exam: code, no: '00101' });
      return { code, same: O.examCode(' DENEME 1 ', '2026-12-01') === code, other: O.examCode('Deneme 2', '2026-12-01') !== code, t, back: O.parseQr(t), bad: O.parseQr('https://ornek.com'), bad2: O.parseQr('4D1A-OK1|x|12a') };
    });
    expect(r.code).toMatch(/^[0-9a-z]{6}$/);
    expect(r.same).toBe(true);
    expect(r.other).toBe(true);
    expect(r.t).toBe(`4D1A-OK1|${r.code}|00101|`);
    expect(r.back).toEqual({ exam: r.code, no: '00101', booklet: '' });
    expect(r.bad).toBeNull();
    expect(r.bad2).toBeNull();
  });

  test('numara karekoddan alınır; başka sınavın formu uyarı verir; dış istek yok', async ({ page }) => {
    const external = trackExternalRequests(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/optik-okuma/kurum/');
    await setupStudents(page);
    await createExam(page);
    // form PDF'i karekodla iner
    const [fd] = await Promise.all([page.waitForEvent('download'), page.locator('#ex-student-pdf').click()]);
    expect(readFileSync((await fd.path())!, 'latin1')).toMatch(/\/Count 3\b/);
    await page.locator('#tab-okuma').click();
    const mk = (o: any) => page.evaluate(async (o) => {
      const F = await import('/optik-okuma/form.js'), O = await import('/optik-okuma/logic.js');
      const qrm = await F.qrModules(O.qrText({ exam: O.examCode(o.exam, '2026-12-01'), no: o.qrNo }));
      // basılı numara yok; öğrenci yuvarlaklara yanlış numara kodlamış
      return F.sample(40, 5, o.key, o.seed, { rot: o.rot, no: o.scribble, student: { name: o.name, no: '', cls: '', qrm } }).canvas.toDataURL('image/png').split(',')[1];
    }, o).then((b) => Buffer.from(b, 'base64'));
    const files = [
      { name: 'q1.png', mimeType: 'image/png', buffer: await mk({ exam: 'Deneme 1', qrNo: '102', scribble: '777', name: 'Mert Yıldız', key: KEY, seed: 71, rot: 1.1 }) },
      { name: 'q2.png', mimeType: 'image/png', buffer: await mk({ exam: 'Başka Sınav', qrNo: '203', scribble: '', name: 'Zeynep Arslan', key: KEY, seed: 72, rot: -0.7 }) },
    ];
    await page.locator('#rd-drop input[type=file]').setInputFiles(files);
    await expect(page.locator('#rd-rows tr')).toHaveCount(2, { timeout: 30_000 });
    const r1 = page.locator('#rd-rows tr').nth(0), r2 = page.locator('#rd-rows tr').nth(1);
    await expect(r1).toContainText('Mert Yıldız');
    await expect(r1).toContainText('102');
    await expect(r1).toContainText(/karekoddan alındı|soru kontrol/);
    await expect(r2).toContainText('Zeynep Arslan');
    await expect(r2).toContainText('başka bir sınav için basılmış');
    await expect(page.locator('#rd-summary')).toContainText('0 kâğıt öğrenciyle eşleşmedi');
    // form basıldıktan sonra sınavın adı değişirse basılı kâğıt yine bu sınavındır
    await page.locator('#tab-sinav').click(); await page.locator('#ex-rows button').first().click();
    await page.locator('#ex-ad').fill('Deneme Bir'); await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('"Deneme Bir" kaydedildi');
    await page.locator('#tab-okuma').click();
    await page.locator('#rd-drop input[type=file]').setInputFiles([
      { name: 'q3.png', mimeType: 'image/png', buffer: await mk({ exam: 'Deneme 1', qrNo: '101', scribble: '', name: 'Elif Kaya', key: KEY, seed: 73, rot: 0.4 }) }]);
    await expect(page.locator('#rd-rows tr')).toHaveCount(3, { timeout: 30_000 });
    const r3 = page.locator('#rd-rows tr').nth(2);
    await expect(r3).toContainText('Elif Kaya');
    await expect(r3).not.toContainText('başka bir sınav için basılmış');
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
  });
});

test.describe('Optik Okuma dört kitapçık (A–D)', () => {
  test('A–D kitapçıklı sınav: form dört yuvarlak basar, kâğıttaki türe göre ayrı anahtarla puanlanır; A/B formu değişmez', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    // geometri: dört kitapçık yuvarlağı ad ve numara kutularına taşmaz; A/B düzeni eskisiyle aynı
    const g = await page.evaluate(async () => {
      const O = await import('/optik-okuma/logic.js');
      const four = [0, 1, 2, 3].map((k) => O.bookletBubble(k, 4)), two = [0, 1].map((k) => O.bookletBubble(k, 2));
      return { four, two, nameEnd: O.NAME.x + O.NAME.w, noStart: O.NO.x0 - 2.6, r: O.BOOK4.r };
    });
    expect(g.two).toEqual([[126, 33], [136, 33]]);
    expect(g.four[0][0] - 4.5).toBeGreaterThan(g.nameEnd); // kutu kenarı
    expect(g.four[3][0] + 4.5).toBeLessThan(g.noStart);
    await setupStudents(page);
    const KEYS: Record<string, string> = { A: KEY, B: KEY.slice(10) + KEY.slice(0, 10), C: KEY.slice(20) + KEY.slice(0, 20), D: KEY.split('').reverse().join('') };
    await page.locator('#tab-sinav').click();
    await page.locator('#ex-new').click();
    await page.locator('#ex-ad').fill('Dört kitapçık');
    await page.locator('#ex-n').fill('40');
    await page.locator('#ex-booklet').check();
    await page.locator('#ex-books').selectOption('4');
    for (const L of 'ABCD') await page.locator(`#ex-key${L}`).fill(KEYS[L]);
    await expect(page.locator('#ex-keyD-info')).toContainText('40 / 40');
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('"Dört kitapçık" kaydedildi');
    // boş form PDF'i
    const [fd] = await Promise.all([page.waitForEvent('download'), page.locator('#ex-form-pdf').click()]);
    expect((await fd.path())).toBeTruthy();
    // üç öğrenci: C, D ve B kitapçığı
    const plan = [['101', 'Elif Kaya', 'C'], ['102', 'Mert Yıldız', 'D'], ['203', 'Zeynep Arslan', 'B']];
    const files = [], expected: Record<string, number> = {};
    for (const [i, [no, name, L]] of plan.entries()) {
      const r = await page.evaluate(async (o) => {
        const F = await import('/optik-okuma/form.js');
        const s = F.sample(40, 5, o.key, o.seed, { booklet: o.L, books: 4, no: o.no, name: o.name, rot: o.rot });
        return { b64: s.canvas.toDataURL('image/png').split(',')[1], truth: s.truth };
      }, { key: KEYS[L], seed: 300 + i, L, no, name, rot: i === 1 ? -0.7 : 0.6 });
      expected[no] = r.truth.filter((p: number, q: number) => p >= 0 && 'ABCDE'[p] === KEYS[L][q]).length;
      files.push({ name: `k${i}.png`, mimeType: 'image/png', buffer: Buffer.from(r.b64, 'base64') });
    }
    await page.locator('#tab-okuma').click();
    await page.locator('#rd-drop input[type=file]').setInputFiles(files);
    await expect(page.locator('#rd-rows tr')).toHaveCount(3, { timeout: 30_000 });
    for (const [i, [, , L]] of plan.entries()) await expect(page.locator('#rd-rows tr').nth(i)).toContainText(L);
    await page.locator('#tab-sonuc').click();
    await expect(page.locator('#rs-rows tr')).toHaveCount(3);
    for (const [no, , L] of plan) {
      const row = page.locator('#rs-rows tr', { hasText: no });
      await expect(row.locator('td').nth(5)).toHaveText(L);
      await expect(row.locator('td').nth(6)).toHaveText(String(expected[no]));
    }
  });
});

test.describe('Optik Okuma soru iptali', () => {
  test('iptal edilen soru değerlendirme dışı ya da herkese doğru sayılır; sonuçlar kendiliğinden yeniden hesaplanır', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const pure = await page.evaluate(async () => {
      const A = await import('/optik-okuma/kurum/analiz.js');
      return { p: A.parseCancelled('3, 5-6\nB: 2', 10, 2), bad: A.parseCancelled('0, 11, x\nC: 1', 10, 2).errors.length };
    });
    expect(pure.p.map).toEqual({ A: [3, 5, 6], B: [2] });
    expect(pure.bad).toBe(4);
    await setupStudents(page);
    await createExam(page, 'İptal denemesi');
    const r = await page.evaluate(async (key) => {
      const F = await import('/optik-okuma/form.js');
      const s = F.sample(40, 5, key, 11, { no: '101', name: 'Elif Kaya' });
      return { b64: s.canvas.toDataURL('image/png').split(',')[1], truth: s.truth };
    }, KEY);
    const ok = (q: number) => r.truth[q] >= 0 && 'ABCDE'[r.truth[q]] === KEY[q];
    const D0 = r.truth.filter((_: number, q: number) => ok(q)).length;
    await page.locator('#tab-okuma').click();
    await page.locator('#rd-drop input[type=file]').setInputFiles({ name: 'k.png', mimeType: 'image/png', buffer: Buffer.from(r.b64, 'base64') });
    await expect(page.locator('#rd-rows tr')).toHaveCount(1, { timeout: 30_000 });
    await page.locator('#tab-sonuc').click();
    const dCell = page.locator('#rs-rows tr').first().locator('td').nth(5);
    await expect(dCell).toHaveText(String(D0));
    // 1–4 iptal: değerlendirme dışı
    const cancelled = [0, 1, 2, 3], lost = cancelled.filter(ok).length;
    await page.locator('#tab-sinav').click();
    await page.locator('#ex-rows tr').first().getByRole('button', { name: /Düzenle/ }).click();
    await page.locator('#ex-more-iptal summary').click();
    await page.locator('#ex-iptal').fill('1-4');
    await expect(page.locator('#ex-iptal-info')).toContainText('İptal: 1, 2, 3, 4');
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('1 sonuç yeniden hesaplandı');
    await page.locator('#tab-sonuc').click();
    await expect(dCell).toHaveText(String(D0 - lost));
    await expect(page.locator('#rs-info')).toContainText('İptal edilen sorular: 1, 2, 3, 4 (değerlendirme dışı; kalan soruların değeri yeniden hesaplandı)');
    // herkese doğru
    await page.locator('#tab-sinav').click();
    await page.locator('#ex-rows tr').first().getByRole('button', { name: /Düzenle/ }).click();
    await page.locator('#ex-iptal-kural').selectOption('dogru');
    await page.locator('#ex-form button[type=submit]').click();
    await page.locator('#tab-sonuc').click();
    await expect(dCell).toHaveText(String(D0 - lost + 4));
    await expect(page.locator('#rs-info')).toContainText('herkese doğru sayıldı');
  });
});

test.describe('Optik Okuma veri bütünlüğü', () => {
  test('aynı numaralı farklı kâğıt üzerine yazılmaz; sonuç düzeltilir, silinir; girmeyenler listelenir', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/optik-okuma/kurum/');
    await setupStudents(page);
    await createExam(page);
    await page.locator('#tab-okuma').click();
    const elif = { name: 'Elif Kaya', no: '101', cls: '' };
    const k1 = await sheet(page, { n: 40, key: KEY, seed: 71, student: elif });
    const k2 = await sheet(page, { n: 40, key: KEY, seed: 93, student: elif }); // başka öğrenci aynı numarayı kodlamış
    await page.locator('#rd-drop input[type=file]').setInputFiles([{ name: 'a.png', mimeType: 'image/png', buffer: k1 }, { name: 'b.png', mimeType: 'image/png', buffer: k2 }]);
    await expect(page.locator('#rd-rows tr')).toHaveCount(2, { timeout: 30_000 });
    await expect(page.locator('#rd-rows tr').nth(0)).toContainText('Kaydedildi');
    await expect(page.locator('#rd-rows tr').nth(1)).toContainText('Numara çakışması: kaydedilmedi (kayıtlı kâğıt: a.png)');
    await expect(page.locator('#rd-summary')).toContainText('1 kâğıtta numara çakışması');
    // aynı kâğıdın yeniden taranması çakışma sayılmaz
    await page.locator('#rd-drop input[type=file]').setInputFiles([{ name: 'a2.png', mimeType: 'image/png', buffer: k1 }]);
    await expect(page.locator('#rd-rows tr')).toHaveCount(3, { timeout: 30_000 });
    await expect(page.locator('#rd-rows tr').nth(2)).toContainText('Tekrar okundu, güncellendi');
    // çakışan kâğıt doğru öğrenciye (102) bağlanır
    await page.locator('#rd-rows tr').nth(1).locator('select').selectOption('102');
    await expect(page.locator('#rd-rows tr').nth(1)).toContainText('Mert Yıldız');
    await expect(page.locator('#rd-summary')).not.toContainText('çakışması');
    // sonuçlar: 2 kâğıt, 203 girmedi
    await page.locator('#tab-sonuc').click();
    await expect(page.locator('#rs-rows tr')).toHaveCount(2);
    await expect(page.locator('#rs-absent-title')).toHaveText('Sınava girmeyenler (1)');
    await expect(page.locator('#rs-absent-list')).toContainText('203 · Zeynep Arslan');
    // düzelt: Mert'in sonucu aslında Zeynep'in
    const mert = page.locator('#rs-rows tr', { hasText: 'Mert Yıldız' });
    await mert.getByRole('button', { name: 'Düzelt: Mert Yıldız' }).click();
    await page.locator('#rs-rows tr.kp-edit select').selectOption('101');
    await page.locator('#rs-rows tr.kp-edit').getByRole('button', { name: 'Kaydet' }).click();
    await expect(page.locator('#kp-error')).toContainText('101 numaralı öğrencinin bu sınavda zaten bir sonucu var');
    await page.locator('#rs-rows tr.kp-edit select').selectOption('203');
    await page.locator('#rs-rows tr.kp-edit').getByRole('button', { name: 'Kaydet' }).click();
    await expect(page.locator('#kp-status')).toContainText('Sonuç düzeltildi');
    await expect(page.locator('#rs-rows')).toContainText('Zeynep Arslan');
    await expect(page.locator('#rs-absent-list')).toContainText('102 · Mert Yıldız');
    // Excel'de girmeyenler sayfası
    const [xl] = await Promise.all([page.waitForEvent('download'), page.locator('#rs-xlsx').click()]);
    const names = await page.evaluate(async (b64) => { const X = (window as any).XLSX; return X.read(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), { type: 'array' }).SheetNames; }, readFileSync((await xl.path())!).toString('base64'));
    expect(names).toEqual(['Deneme 1', 'Girmeyenler']);
    // sil: iki adımlı
    const del = page.getByRole('button', { name: 'Sil: Zeynep Arslan' });
    await del.click();
    await expect(del).toHaveText('Silinsin mi? Evet');
    await expect(page.locator('#rs-rows tr')).toHaveCount(2);
    await del.click();
    await expect(page.locator('#kp-status')).toContainText('Zeynep Arslan sonucu silindi');
    await expect(page.locator('#rs-rows tr')).toHaveCount(1);
    await expect(page.locator('#rs-absent-title')).toHaveText('Sınava girmeyenler (2)');
    expect(errors).toEqual([]);
  });

  test('aynı kâğıt benzerliği ve girmeyenler (saf işlevler)', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const A = await import('/optik-okuma/kurum/analiz.js');
      return { same: A.sameSheet('ABCDE ABC', 'ABCDE ABC'), near: A.sameSheet('ABCDEABCDE', 'ABCDEABCDA'), diff: A.sameSheet('ABCDEABCDE', 'BACDEEDCBA'), empty: A.sameSheet('   ', ''),
        abs: A.absentees([{ no: '1', sinif: 'A' }, { no: '2', sinif: 'B' }, { no: '3', sinif: 'A' }], [{ no: '1' }], 'A').map((s: any) => s.no) };
    });
    expect(r.same).toBe(1); expect(r.near).toBe(0.9); expect(r.diff).toBeLessThan(0.6); expect(r.empty).toBe(1);
    expect(r.abs).toEqual(['3']);
  });
});

test.describe('Optik Okuma kontrol kuyruğu ve yayın denetimi', () => {
  test('öğrencisi belirsiz kâğıt kuyrukta aranarak eşlenir, geri alınır; kontrol bitmeden karne uyarı verir', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/optik-okuma/kurum/');
    await setupStudents(page);
    await createExam(page);
    await page.locator('#tab-okuma').click();
    // numarasız kâğıt (öğrenci numara kodlamamış) + soluk işaretli kayıtlı kâğıt
    const a = await sheet(page, { n: 40, key: KEY, seed: 61, name: 'Zeynep A.' });
    const b = await sheet(page, { n: 40, key: KEY, seed: 62, no: '101', name: 'Elif K.', faint: 7, dbl: 12 });
    await page.locator('#rd-drop input[type=file]').setInputFiles([{ name: 'a.png', mimeType: 'image/png', buffer: a }, { name: 'b.png', mimeType: 'image/png', buffer: b }]);
    await expect(page.locator('#rd-rows tr')).toHaveCount(2, { timeout: 30_000 });
    // kontrol bitmeden sonuçlar: uyarı kutusu ve iki basışlı karne
    await page.locator('#tab-sonuc').click();
    await expect(page.locator('#rs-warn')).toBeVisible();
    await expect(page.locator('#rs-warn-text')).toContainText('1 kâğıtta karara bağlanmamış şüpheli işaret var');
    await expect(page.locator('#rs-rows')).toContainText('soru kontrol bekliyor');
    let downloaded = false; page.on('download', () => { downloaded = true; });
    await page.locator('#rs-karne').click();
    await expect(page.locator('#kp-error')).toContainText('1 kâğıt kontrol bekliyor');
    expect(downloaded).toBe(false);
    // kuyruk: önce numarasız kâğıdın öğrencisi
    await page.locator('#tab-okuma').click();
    await page.locator('#rd-review').click();
    await expect(page.locator('#rd-rv-info')).toContainText('a.png · öğrenci belirsiz: öğrenci numarası okunamadı');
    await expect(page.locator('#rd-rv-name')).toBeVisible();
    await expect(page.locator('#rd-rv-search')).toBeFocused();
    await page.keyboard.type('zey');
    await expect(page.locator('#rd-rv-list option')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(page.locator('#rd-rows tr').nth(0)).toContainText('Zeynep Arslan');
    // sonra b.png'nin soruları; geri al ile öğrenci kararına dönülür
    await expect(page.locator('#rd-rv-info')).toContainText('b.png');
    await expect(page.locator('#rd-review-panel')).toHaveAttribute('aria-busy', 'false'); // "b.png açılıyor…" yazarken tuş alınmaz
    await page.locator('#rd-review-panel').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#rd-rv-info')).toContainText('a.png · öğrenci belirsiz');
    await expect(page.locator('#rd-rows tr').nth(0).locator('select')).toHaveCount(1);
    await page.locator('#rd-rv-search').fill('203');
    await page.getByRole('button', { name: 'Bu öğrenciye yaz' }).click();
    await expect(page.locator('#rd-rows tr').nth(0)).toContainText('Zeynep Arslan');
    await expect(page.locator('#rd-rv-info')).toContainText('b.png'); // döngü, eski sorunun yazısıyla başlamasın
    // kalan sorular okunduğu gibi
    for (let i = 0; i < 4; i++) {
      await expect(page.locator('#rd-review-panel')).toHaveAttribute('aria-busy', 'false'); // soru çizilmeden karar alınmaz
      if (await page.locator('#rd-rv-info').textContent().then((t) => t!.includes('Kuyruk boş'))) break;
      await page.locator('#rd-review-panel').focus(); await page.keyboard.press('Enter');
    }
    await expect(page.locator('#rd-rv-info')).toContainText('Kuyruk boş');
    await page.keyboard.press('Escape');
    await page.locator('#tab-sonuc').click();
    await expect(page.locator('#rs-rows tr')).toHaveCount(2);
    await expect(page.locator('#rs-warn')).toBeHidden();
    const [kr] = await Promise.all([page.waitForEvent('download'), page.locator('#rs-karne').click()]);
    expect(readFileSync((await kr.path())!, 'latin1')).toMatch(/\/Count 2\b/);
    expect(errors).toEqual([]);
  });

  test('ekranda olmayan kâğıtların şüpheli işaretleri okunduğu gibi kabul edilebilir', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    await setupStudents(page);
    await createExam(page);
    await page.locator('#tab-okuma').click();
    const b = await sheet(page, { n: 40, key: KEY, seed: 64, no: '102', faint: 3 });
    await page.locator('#rd-drop input[type=file]').setInputFiles([{ name: 'b.png', mimeType: 'image/png', buffer: b }]);
    await expect(page.locator('#rd-rows tr')).toHaveCount(1, { timeout: 30_000 });
    await page.reload(); // oturum kapandı, kâğıt görüntüsü yok
    await page.locator('#tab-sonuc').click();
    await expect(page.locator('#rs-warn')).toBeVisible();
    await page.locator('#rs-accept').click();
    await expect(page.locator('#kp-status')).toContainText('1 kâğıttaki soluk ya da silinmiş işaret şüphesi okunduğu gibi kabul edildi');
    await expect(page.locator('#rs-warn')).toBeHidden();
    await expect(page.locator('#rs-rows')).not.toContainText('kontrol bekliyor');
  });
});

test.describe('Optik Okuma kurum TXT/DAT dışa aktarımı', () => {
  test('düzen hazır şablondan seçilir, saklanır; dosya Windows-1254 ya da UTF-8 iner', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/optik-okuma/kurum/');
    await setupStudents(page);
    await createExam(page);
    await page.locator('#tab-aktar').click();
    const line = (no: string, ad: string, bk: string, ans: string) => no.padStart(6, '0') + ad.padEnd(20) + bk + ans.padEnd(40);
    await page.locator('#im-fmt').setInputFiles({ name: 'f.fmt', mimeType: 'text/plain', buffer: Buffer.from('NO,1,6\nAD,7,20\nKITAPCIK,27,1\nCEVAP,28,40\n') });
    await page.locator('#im-file').setInputFiles({ name: 'o.dat', mimeType: 'text/plain', buffer: Buffer.from([line('101', 'ELIF KAYA', 'A', KEY), line('203', 'ZEYNEP', 'A', 'AB*D' + ' '.repeat(36))].join('\r\n')) });
    await page.locator('#im-run').click();
    await expect(page.locator('#kp-status')).toContainText('2 sonuç');
    await page.locator('#tab-sonuc').click();
    await page.locator('#rs-sort').selectOption('no');
    await page.locator('#rs-fixed').click();
    await expect(page.locator('#rs-fixed-box')).toBeVisible();
    // varsayılan: sıfırlı numara + ad + şube + kitapçık + cevaplar
    await expect(page.locator('#rs-layout')).toHaveValue('no0:6\nad:20\nsinif:4\nkitapcik:1\ncevaplar');
    await expect(page.locator('#rs-layout-info')).toContainText('Satır uzunluğu 71 karakter');
    await expect(page.locator('#rs-layout-preview')).toContainText('000101ELİF·KAYA');
    const [d1] = await Promise.all([page.waitForEvent('download'), page.locator('#rs-txt').click()]);
    expect(d1.suggestedFilename()).toBe('sonuclar-deneme-1.txt');
    const b1 = readFileSync((await d1.path())!);
    const lines = b1.toString('latin1').split('\r\n');
    expect(lines.length).toBe(3); // iki satır + son satır sonu
    expect(lines[0].length).toBe(71);
    expect(b1.indexOf(0xDD)).toBe(8); // "ELİF" içindeki İ, Windows-1254'te 0xDD
    expect(lines[1].slice(0, 6)).toBe('000203');
    expect(lines[1].slice(26, 30)).toBe('12-B');
    expect(lines[1].slice(31, 35)).toBe('AB*D');
    // elle düzen + UTF-8; düzen yeniden açılışta saklı kalır
    await page.locator('#rs-layout').fill('sira:3\nno:8\nsabit:|\ncevaplar:10');
    await page.locator('#rs-layout').blur();
    await page.locator('#rs-enc').selectOption('utf8');
    const [d2] = await Promise.all([page.waitForEvent('download'), page.locator('#rs-dat').click()]);
    expect(d2.suggestedFilename()).toBe('sonuclar-deneme-1.dat');
    expect(readFileSync((await d2.path())!, 'utf8').split('\r\n')[0]).toBe('001101     |' + KEY.slice(0, 10));
    await page.locator('#rs-layout').fill('bilinmeyen:3');
    await expect(page.locator('#rs-layout-info')).toContainText('anlaşılamadı');
    await page.locator('#rs-layout').fill('sira:3\nno:8\nsabit:|\ncevaplar:10');
    await page.locator('#rs-layout').blur();
    await page.reload();
    await page.locator('#tab-sonuc').click();
    await page.locator('#rs-fixed').click();
    await expect(page.locator('#rs-layout')).toHaveValue('sira:3\nno:8\nsabit:|\ncevaplar:10');
    await expect(page.locator('#rs-enc')).toHaveValue('utf8');
    expect(errors).toEqual([]);
  });
});

test.describe('Optik Okuma kazanım dosyası ve veli SMS listesi', () => {
  test('yayınevi dosyasından kazanım, ders ve anahtar gelir; SMS listesi kişiye özel mesajla iner', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/optik-okuma/kurum/');
    await setupStudents(page);
    await page.locator('#tab-sinav').click();
    await page.locator('#ex-new').click();
    await page.locator('#ex-ad').fill('Yayınevi Denemesi');
    await page.locator('#ex-tarih').fill('2026-12-05');
    await page.locator('#ex-n').fill('40');
    await page.locator('#ex-sections').fill('');
    const csv = ['Yayınevi deneme 1 kazanım listesi', 'Soru No;Ders;Kazanım Kodu;Kazanım;Cevap',
      ...Array.from({ length: 40 }, (_, i) => `${i + 1};${i < 20 ? 'Türkçe' : 'Matematik'};${i < 20 ? 'T.8.1.' + (1 + Math.floor(i / 10)) : 'M.8.2.1'};${i < 20 ? 'Paragraf' : 'Problemler'};${KEY[i]}`)].join('\n');
    await page.locator('#ex-kazfile').setInputFiles({ name: 'kazanim.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await expect(page.locator('#kp-status')).toContainText('Dosyadan alındı: 40 sorunun kazanımı, cevap anahtarı, ders aralıkları');
    await expect(page.locator('#ex-keyA')).toHaveValue(KEY);
    await expect(page.locator('#ex-sections')).toHaveValue('Türkçe 1-20\nMatematik 21-40');
    await expect(page.locator('#ex-kazanim')).toHaveValue(/^1: T\.8\.1\.1 Paragraf\n/);
    await expect(page.locator('#ex-kazanim-info')).toContainText('40 soruya kazanım atandı');
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('kaydedildi');
    // okuma: iki öğrenci (yalnızca 101'in veli telefonu var)
    await page.locator('#tab-okuma').click();
    const files = [];
    for (const [i, no] of ['101', '102'].entries()) files.push({ name: `k${i}.png`, mimeType: 'image/png', buffer: await sheet(page, { n: 40, key: KEY, seed: 80 + i, student: { name: 'x', no, cls: '' } }) });
    await page.locator('#rd-drop input[type=file]').setInputFiles(files);
    await expect(page.locator('#rd-rows tr')).toHaveCount(2, { timeout: 30_000 });
    await page.locator('#tab-analiz').click();
    await expect(page.locator('#an-out-rows tr')).toHaveCount(3);
    await page.locator('#tab-sonuc').click();
    await page.locator('#rs-links').click();
    await expect(page.locator('#rs-links-box')).toBeVisible();
    await page.locator('#rs-sms-tpl').fill('{ad} {sinav} netiniz {net}, sıra {sira}/{n}. {baglanti}');
    const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#rs-sms-csv').click()]);
    expect(d.suggestedFilename()).toBe('sms-yayinevi-denemesi.csv');
    const rows = readFileSync((await d.path())!, 'utf8').replace(/^\uFEFF/, '').split('\r\n');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatch(/^905321112233;Elif Kaya Yayınevi Denemesi netiniz \d+,\d\d, sıra [12]\/2\. https?:\/\/[^;]+\/optik-okuma\/karne\/#/);
    await expect(page.locator('#rs-sms-info')).toContainText('1 veli listeye alındı, 1 öğrencinin geçerli veli telefonu yok');
    expect(errors).toEqual([]);
  });

  test('kazanım dosyası, telefon ve şablon (saf işlevler)', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const A = await import('/optik-okuma/kurum/analiz.js');
      const a = A.outcomesFromRows([['Soru', 'Konu'], ['2', 'Üslü sayılar'], ['1', 'Kareköklü'], ['9', 'fazla'], ['', '']], 5);
      const bad = A.outcomesFromRows([['a', 'b'], ['1', 'x']], 5);
      return { a, bad: bad.errors[0], tel: ['0532 111 22 33', '+90 (532) 111-2233', '5321112233', '0212 111 22 33', ''].map(A.smsPhone), t: A.fillTemplate('{ad}: {net} {yok}', { ad: 'Ali', net: '12,50' }) };
    });
    expect(r.a.kazanimText).toBe('1: Kareköklü\n2: Üslü sayılar');
    expect(r.a.key).toBe(''); expect(r.a.sectionsText).toBe(''); expect(r.a.errors).toHaveLength(1);
    expect(r.bad).toContain('Başlık satırı bulunamadı');
    expect(r.tel).toEqual(['905321112233', '905321112233', '905321112233', '', '']);
    expect(r.t).toBe('Ali: 12,50 –');
  });
});
