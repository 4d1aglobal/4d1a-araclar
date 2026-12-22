// Kod incelemesinde bulunan hataların geri gelmemesi için testler (Aralık 2026).
import { test, expect, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const KEY = 'ABCDEEDCBAABCDEEDCBAABCDEEDCBAABCDEEDCBA'; // 40 soru
const png = (name: string, buffer: Buffer) => ({ name, mimeType: 'image/png', buffer });

async function sheet(page: Page, o: any) {
  const b64 = await page.evaluate(async (opts) => {
    const F = await import('/optik-okuma/form.js');
    return F.sample(opts.n, 5, opts.key, opts.seed, opts).canvas.toDataURL('image/png').split(',')[1];
  }, { n: 40, key: KEY, ...o });
  return Buffer.from(b64, 'base64');
}
/** Kayıtları doğrudan yerel depoya yazar ve paneli açar. */
async function panel(page: Page, data: Record<string, any[]>) {
  await page.goto('/optik-okuma/kurum/');
  await page.evaluate(async (d) => {
    const DB = await import('/optik-okuma/kurum/db.js');
    await DB.wipe(); for (const k in d) await DB.putMany(k, d[k]);
  }, data);
  await page.reload();
  await expect(page.locator('#st-count')).toContainText(`toplam ${data.ogrenci.length}`);
}
const all = (page: Page, store: string): Promise<any[]> => page.evaluate(async (s) => (await import('/optik-okuma/kurum/db.js')).all(s), store);
const exam = (id: number, ad: string, x: any = {}) => ({ id, ad, tarih: `2026-12-0${id}`, sablon: 'serbest', n: 40, choices: 5, penalty: 4, booklet: false, books: 2, keyA: KEY, sections: [], kazanim: [], ...x });
const ELIF = { no: '101', ad: 'Elif Kaya', sinif: '12-A', veliTel: '5321112233' }, MERT = { no: '102', ad: 'Mert Yıldız', sinif: '12-A', veliTel: '' };

test.describe('Optik Okuma gözden geçirme: hesap ve dosya okuma (saf işlevler)', () => {
  test('eksik anahtar, eksik okunan numara ve numara sütunu kararları', async ({ page }) => {
    await page.goto('/optik-okuma/');
    const r = await page.evaluate(async () => {
      const O = await import('/optik-okuma/logic.js');
      const tenA = Array.from({ length: 10 }, () => ({ pick: 0 })), L = (t: string) => O.parseLayout(t).fields;
      const col = (o: Record<number, number>) => Array.from({ length: 10 }, (_, d) => o[d] ?? 0.02);
      return {
        kisa: O.score(tenA, 'BBBBB', 4), bos: O.score(tenA, '', 4),
        no0: O.fixedLine(L('no0:6'), { no: '10?42' }, 1), no0ok: O.fixedLine(L('no0:6'), { no: '42' }, 1),
        rakam: [col({ 3: 0.7 }), col({}), col({ 3: 0.2 }), col({ 3: 0.7, 5: 0.6 }), col({ 3: 0.6, 5: 0.32 }), col({ 3: 0.8, 5: 0.16 })].map((c) => O.digitOf(c)),
        birlesik: [['1', '0', ' ', '4', ' ', ' '], [' ', ' ', '4', '2', ' ', ' '], [' ', ' ', ' ', ' ', ' ', ' ']].map((c) => O.joinDigits(c)),
      };
    });
    // anahtarın bittiği yerden sonraki sorular puanlanmaz ("A" sayılmaz)
    expect(r.kisa).toMatchObject({ D: 0, Y: 5, B: 0, cnt: 5 });
    expect(r.bos).toMatchObject({ D: 0, Y: 0, cnt: 0 });
    expect(r.no0).toBe('      ');
    expect(r.no0ok).toBe('000042');
    expect(r.rakam).toEqual(['3', ' ', '?', '?', '?', '3']);
    expect(r.birlesik).toEqual(['10?4', '42', '']);
  });

  test('soluk kodlanmış hane numarayı kısaltmaz, "?" olur', async ({ page }) => {
    await page.goto('/optik-okuma/');
    const nos = await page.evaluate(async () => {
      const F = await import('/optik-okuma/form.js'), O = await import('/optik-okuma/logic.js'), K = await import('/optik-okuma/okuyucu.js');
      const read = (faint: number) => {
        const ppm = 150 / 25.4, c = F.makeCanvas(Math.round(O.PW * ppm), Math.round(O.PH * ppm)), x = c.getContext('2d')!;
        F.drawForm(x, 40, 5, 'Deneme', ppm);
        const mark = (p: number[], al: number) => { x.fillStyle = `rgba(40,42,48,${al})`; x.beginPath(); x.arc(p[0] * ppm, p[1] * ppm, 1.7 * ppm, 0, 7); x.fill(); };
        for (let q = 0; q < 40; q++) mark(O.bubble(q, q % 5, 40), 0.85);
        [1, 0, 4, 2].forEach((d, i) => mark(O.digitBubble(i, d), i === faint ? 0.24 : 0.85));
        return O.readPage(K.grayOf(c), c.width, c.height, null).no;
      };
      return [read(-1), read(3), read(1)];
    });
    expect(nos).toEqual(['1042', '104?', '1?42']);
  });

  test('öğrenci listesi, anahtar ve CSV dosyası çözümü; iptal edilen soruda yazılı sınavın test puanı', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async (KEY) => {
      const A = await import('/optik-okuma/kurum/analiz.js'), Y = await import('/optik-okuma/kurum/yazili.js');
      const ex: any = { n: 10, choices: 5, penalty: 0, keyA: KEY.slice(0, 10), iptal: { A: [1, 2] }, yazili: [{ ad: '1', max: 50 }], testMax: 50 };
      return {
        ayri: A.studentsFromRows([['ÖRNEK KURS'], [], ['S.No', 'Okul No', 'Adı', 'Soyadı', 'Sınıf', 'Şube', 'Veli Adı', 'Veli Cep Tel'], ['1', '101', 'Elif', 'Kaya', '8', 'A', 'Ayşe Kaya', '05321112233'], ['2', '101', 'Başka', 'Biri', '8', 'A', '', '']]),
        buyuk: A.studentsFromRows([['OGRENCI NO', 'ADI SOYADI', 'SINIFI'], ['7', 'Can Er', '12-B']]).list,
        basliksiz: A.studentsFromRows([['7', 'Can Er', '12-B', '0532']]).list,
        eksik: A.studentsFromRows([['Ad Soyad', 'Sınıf'], ['Can Er', '12-B']]),
        anahtar: [A.keyFromRows([['3', 'C'], ['1', 'A'], ['2', 'B']]), A.keyFromRows([['1', 'A'], ['3', 'C']])],
        csv: [A.parseCsv('No;Ad\r\n1;"Kaya; Elif ""E"""\r\n2;"iki\nsatır"\r\n'), A.parseCsv('No,Ad\n1,"Kaya, Elif"'), A.parseCsv('Ad;Not\nA;84,5\nB;70,1')],
        no: [A.matchNo('000042', [{ no: '42' }]), A.matchNo('042', [{ no: '42' }, { no: '0042' }]), A.matchNo('42', [{ no: '42' }, { no: '042' }]), A.matchNo('10?', [{ no: '10' }])],
        test: Y.combined(ex, A.evaluate(ex, { answers: KEY.slice(0, 10) }, null), [50]),
      };
    }, KEY);
    expect(r.ayri.list).toEqual([{ no: '101', ad: 'Elif Kaya', sinif: '8-A', veliTel: '05321112233' }]);
    expect(r.ayri.errors).toHaveLength(1);
    expect(r.ayri.errors[0]).toContain('101 numarası 4. satırda da var');
    expect(r.buyuk).toEqual([{ no: '7', ad: 'Can Er', sinif: '12-B', veliTel: '' }]);
    expect(r.basliksiz).toEqual([{ no: '7', ad: 'Can Er', sinif: '12-B', veliTel: '0532' }]);
    expect(r.eksik.list).toEqual([]);
    expect(r.eksik.errors[0]).toContain('öğrenci numarası sütunu');
    expect(r.anahtar).toEqual(['ABC', 'A-C']);
    expect(r.csv).toEqual([[['No', 'Ad'], ['1', 'Kaya; Elif "E"'], ['2', 'iki\nsatır']], [['No', 'Ad'], ['1', 'Kaya, Elif']], [['Ad', 'Not'], ['A', '84,5'], ['B', '70,1']]]);
    expect(r.no).toEqual(['42', '042', '42', '10?']);
    expect(r.test).toMatchObject({ test: 50, toplam: 100 });
  });
});

test.describe('Optik Okuma gözden geçirme: kurum paneli', () => {
  test('okunan kâğıt, sınav seçimi değişse de kendi sınavında kalır; geri alma silinen sonucu yerine koyar', async ({ page }) => {
    const errors: string[] = []; page.on('pageerror', (e) => errors.push(String(e)));
    await panel(page, { ogrenci: [ELIF, MERT], sinav: [exam(1, 'Birinci'), exam(2, 'İkinci')], sonuc: [{ id: 9, sinavId: 1, no: '102', answers: 'E'.repeat(40), booklet: '', kaynak: 'eski.png' }] });
    await page.locator('#tab-okuma').click();
    await page.locator('#rd-exam').selectOption('1');
    await page.locator('#rd-drop input[type=file]').setInputFiles([png('a.png', await sheet(page, { seed: 71, no: '101', dbl: 5 })), png('b.png', await sheet(page, { seed: 72, no: '102' }))]);
    await expect(page.locator('#rd-rows tr')).toHaveCount(2, { timeout: 30_000 });
    await expect(page.locator('#kp-status')).toContainText('1 kâğıt "Birinci" sınavına kaydedildi, 1 sayfa kaydedilmedi');
    await page.locator('#rd-exam').selectOption('2');
    await expect(page.locator('#rd-rows tr').first()).toContainText('sınav: Birinci');
    await page.locator('#rd-review').click();
    await expect(page.locator('#rd-rv-info')).toContainText('6. soru');
    await page.keyboard.press('b');
    await expect(page.locator('#rd-rv-info')).toContainText('102 numarası başka bir kâğıtta kayıtlı');
    let rs = await all(page, 'sonuc');
    expect(rs.map((r) => [r.sinavId, r.no]).sort()).toEqual([[1, '101'], [1, '102']]);
    expect(rs.find((r) => r.no === '101').answers[5]).toBe('B');
    // kayıtlı sonucun yerine yaz, sonra geri al
    await page.getByRole('button', { name: 'Kayıtlı sonucu sil, 102 numarasına yaz' }).click();
    await expect(page.locator('#rd-rv-info')).toContainText('Kuyruk boş');
    expect((await all(page, 'sonuc')).find((r) => r.no === '102').kaynak).toBe('b.png');
    await page.getByRole('button', { name: 'Geri al' }).click();
    await expect(page.locator('#rd-rv-info')).toContainText('102 numarası başka bir kâğıtta kayıtlı');
    rs = await all(page, 'sonuc');
    expect(rs).toHaveLength(2);
    expect(rs.find((r) => r.no === '102')).toMatchObject({ id: 9, answers: 'E'.repeat(40), kaynak: 'eski.png' });
    expect(errors).toEqual([]);
  });

  test('öğrenci silme onay ister; numara değişince sonuç, yazılı puan ve salon yeri taşınır', async ({ page }) => {
    const salon = { salonlar: [{ ad: 'S1', kap: 5 }], atama: { 101: [0, 1, ''] }, kalan: [] };
    await panel(page, { ogrenci: [ELIF, MERT], sinav: [exam(1, 'Birinci', { yaziliPuan: { 101: [7] }, salon }), exam(2, 'İkinci')], sonuc: [{ sinavId: 1, no: '101', answers: KEY }, { sinavId: 2, no: '101', answers: KEY }, { sinavId: 2, no: '555', answers: KEY }] });
    await page.getByRole('button', { name: 'Elif Kaya düzenle' }).click();
    await page.locator('#st-no').fill('555');
    await page.locator('#st-save').click();
    await expect(page.locator('#kp-status')).toContainText('1 sınav sonucu yeni numaraya taşındı');
    await expect(page.locator('#kp-status')).toContainText('taşınmadı: İkinci');
    expect((await all(page, 'sonuc')).map((r) => `${r.sinavId}:${r.no}`).sort()).toEqual(['1:555', '2:101', '2:555']);
    const x = (await all(page, 'sinav')).find((e) => e.id === 1);
    expect(x.yaziliPuan).toEqual({ 555: [7] });
    expect(x.salon.atama).toEqual({ 555: [0, 1, ''] });
    const del = page.getByRole('button', { name: 'Mert Yıldız sil' });
    await del.click();
    await expect(del).toHaveText('Silinsin mi? Evet');
    expect(await all(page, 'ogrenci')).toHaveLength(2);
    await del.click();
    await expect(page.locator('#st-rows tr')).toHaveCount(1);
  });

  test('yazılı puanlar aynı anda girilse de hiçbiri kaybolmaz', async ({ page }) => {
    await panel(page, { ogrenci: [ELIF, MERT], sinav: [exam(1, 'Yazılı', { yazili: [{ ad: '1', max: 20 }, { ad: '2', max: 30 }] })], sonuc: [{ sinavId: 1, no: '101', answers: KEY }, { sinavId: 1, no: '102', answers: KEY }] });
    await page.locator('#tab-sonuc').click();
    await expect(page.locator('#yz-rows input')).toHaveCount(4);
    // dört hücre beklemeden peş peşe değişir
    await page.locator('#yz-rows').evaluate((tb) => tb.querySelectorAll('input').forEach((i, k) => { i.value = String(k + 1); i.dispatchEvent(new Event('change')); }));
    await expect.poll(async () => (await all(page, 'sinav'))[0].yaziliPuan).toEqual({ 101: [1, 2], 102: [3, 4] });
    await expect(page.locator('#yz-info')).toContainText('2 / 2 öğrencinin');
  });

  test('cihaz dosyasında yinelenen numara tek sonuç yazar; anahtarsız kâğıt Excel ve CSV sütunlarını kaydırmaz', async ({ page }) => {
    await panel(page, { ogrenci: [{ ...ELIF, no: '42' }, MERT], sinav: [exam(1, 'Birinci', { booklet: true, keyB: KEY, sections: [{ name: 'Türkçe', from: 1, to: 20 }, { name: 'Matematik', from: 21, to: 40 }] })], sonuc: [{ sinavId: 1, no: '42', answers: 'A'.repeat(40), kontrol: 3 }] });
    await page.locator('#tab-aktar').click();
    await page.locator('#im-def').fill('NO 1 6\nKITAPCIK 7 1\nCEVAPLAR 8 40');
    await page.locator('#im-file').setInputFiles({ name: 'o.dat', mimeType: 'text/plain', buffer: Buffer.from([`000042A${KEY}`, `000102 ${KEY}`, `000042B${'C'.repeat(40)}`].join('\r\n')) });
    // 42'nin kayıtlı sonucu dosyadakinden farklı: önce sorulur, vazgeçilirse hiçbir şey yazılmaz
    page.once('dialog', (d) => { expect(d.message()).toContain('1 öğrencinin'); d.dismiss(); });
    await page.locator('#im-run').click();
    await expect(page.locator('#kp-status')).toContainText('Aktarılmadı');
    expect((await all(page, 'sonuc'))[0].answers).toBe('A'.repeat(40));
    page.once('dialog', (d) => d.accept());
    await page.locator('#im-run').click();
    await expect(page.locator('#kp-status')).toContainText('2 sonuç "Birinci" sınavına aktarıldı');
    await expect(page.locator('#kp-status')).toContainText('birden çok kez geçen numaralar (ilk satırları alındı, kontrol edin): 42');
    const rs = await all(page, 'sonuc');
    expect(rs).toHaveLength(2);
    expect(rs.find((r) => r.no === '42')).toMatchObject({ answers: KEY, booklet: 'A', kontrol: 0 });
    await page.locator('#tab-sonuc').click();
    await expect(page.locator('#rs-rows tr')).toHaveCount(2);
    // B anahtarı ve kitapçık türü eksik: ilk basış uyarır, ikinci basış indirir
    await page.locator('#rs-csv').click();
    await expect(page.locator('#kp-error')).toContainText('bir kez daha basın');
    const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#rs-csv').click()]);
    const rows = readFileSync((await d.path())!, 'utf8').replace('\uFEFF', '').split('\r\n').map((l) => l.split(';'));
    expect(rows[2]).toHaveLength(rows[0].length);
    expect(rows[2][rows[0].indexOf('Cevaplar')]).toBe(KEY);
    expect(rows[2][rows[0].indexOf('Net')]).toBe('');
  });

  test('numarası okunamayan kâğıt saklanır; öğrenciye yazma kararı geri alınınca silinen eski sonuç yerine konur', async ({ page }) => {
    await panel(page, { ogrenci: [ELIF, MERT], sinav: [exam(1, 'Birinci')], sonuc: [{ sinavId: 1, no: '101', answers: 'B'.repeat(40), kontrol: 0, kaynak: 'eski.png' }] });
    await page.locator('#tab-okuma').click();
    await page.locator('#rd-drop input[type=file]').setInputFiles(png('numarasiz.png', await sheet(page, { seed: 51, no: '' })));
    await expect(page.locator('#rd-rows tr').first()).toContainText('Numarasız saklandı', { timeout: 30_000 });
    let rs = await all(page, 'sonuc');
    expect(rs).toHaveLength(2);
    expect(rs.find((r) => r.eslesmedi).no).toMatch(/^\?/);
    await page.locator('#rd-review').click();
    // sonucu olan öğrenci seçilirse yazılmaz ve kâğıt yine numarasız kalır
    await page.locator('#rd-rv-list').selectOption('101');
    await page.locator('#rd-rv-buttons').getByRole('button', { name: 'Bu öğrenciye yaz' }).click();
    await expect(page.locator('#kp-error')).toContainText('başka bir kâğıdı kayıtlı');
    expect(await all(page, 'sonuc')).toHaveLength(2);
    // boştaki öğrenciye yazılır, geri alınınca kâğıt yeniden eşleşmemiş olur
    await page.locator('#rd-rv-list').selectOption('102');
    await page.locator('#rd-rv-buttons').getByRole('button', { name: 'Bu öğrenciye yaz' }).click();
    await expect.poll(async () => (await all(page, 'sonuc')).map((r) => r.no).sort()).toEqual(['101', '102']);
    await page.locator('#rd-rv-buttons').getByRole('button', { name: 'Geri al' }).click();
    await expect.poll(async () => (await all(page, 'sonuc')).filter((r) => r.eslesmedi).length).toBe(1);
    rs = await all(page, 'sonuc');
    expect(rs.find((r) => r.no === '101').kaynak).toBe('eski.png');
  });

  test('bozuk yedek mevcut veriyi silmez; hatalı ders aralığıyla sınav kaydedilmez; mezunlar yeni sınava girmeyen sayılmaz', async ({ page }) => {
    await panel(page, { ogrenci: [ELIF, { ...MERT, sinif: 'Mezun 2026', mezun: '2026' }, { no: '103', ad: 'Can Er', sinif: '12-A' }], sinav: [exam(1, 'Birinci')], sonuc: [{ sinavId: 1, no: '101', answers: KEY }] });
    await page.locator('#tab-kurum').click();
    for (const bad of [{ ogrenci: [null] }, { ogrenci: { a: 1 } }, { sinav: [{ id: {} }], ogrenci: [] }]) {
      await page.locator('#ku-restore').setInputFiles({ name: 'y.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ tur: '4d1a-optik-kurum-yedek', ...bad })) });
      await expect(page.locator('#kp-error')).toContainText('mevcut veriler değiştirilmedi');
      expect(await all(page, 'ogrenci')).toHaveLength(3);
      expect(await all(page, 'sinav')).toHaveLength(1);
      await page.locator('#tab-ogrenci').click(); await page.locator('#tab-kurum').click(); // hata kutusu temizlenir
    }
    await page.locator('#tab-sonuc').click();
    await expect(page.locator('#rs-absent-title')).toHaveText('Sınava girmeyenler (1)');
    await expect(page.locator('#rs-absent-list')).toContainText('103 · Can Er');
    await page.locator('#tab-sinav').click();
    await page.locator('#ex-rows').getByRole('button', { name: 'Düzenle' }).click();
    await page.locator('#ex-sections').fill('Türkçe 1-20\nMatematik 15-40');
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-error')).toContainText('Sınav kaydedilmedi. Ders dağılımı');
    expect((await all(page, 'sinav'))[0].sections).toEqual([]);
  });
});

test.describe('Optik Okuma gözden geçirme: ücretsiz araç', () => {
  test('anahtar sayfası okunamazsa öğrenci kâğıdı anahtar olmaz; anahtardaki boş sorular bildirilir; numara elle düzeltilir', async ({ page }) => {
    await page.goto('/optik-okuma/');
    const blank = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 1100; const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, 800, 1100); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
    const st = await sheet(page, { seed: 31, no: '1042' });
    await page.locator('#opt-firstkey').check();
    await page.locator('#drop input[type=file]').setInputFiles([png('anahtar.png', blank), png('ogrenci.png', st)]);
    await expect(page.locator('#error')).toContainText('anahtar.png: cevap anahtarı sayfası okunamadı', { timeout: 30_000 });
    await expect(page.locator('#opt-key')).toHaveValue('');
    await expect(page.locator('#rows tr')).toHaveCount(0);
    await page.locator('#drop input[type=file]').setInputFiles([png('anahtar.png', await sheet(page, { seed: 32, dbl: 4 })), png('ogrenci.png', st)]);
    await expect(page.locator('#rows tr')).toHaveCount(1, { timeout: 30_000 });
    await expect(page.locator('#error')).toContainText(/şu sorular boş, çift ya da soluk: .*\b5\b/);
    await page.locator('#rows tr').first().click();
    const no = page.getByLabel(/Öğrenci numarası/);
    await expect(no).toHaveValue('1042');
    await no.fill('1043'); await no.press('Enter');
    await expect(page.locator('#rows tr').first().locator('td').nth(3)).toHaveText('1043');
  });
});
