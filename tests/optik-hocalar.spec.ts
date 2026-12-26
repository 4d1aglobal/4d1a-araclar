// Uzman öğretmen ve itirazcı öğretmen gözüyle yapılan incelemede (22 Aralık 2026) bulunan hataların testleri.
// Kâğıtlar yapaydır; gerçek kalem ve tarayıcı doğrulaması değildir.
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

const oku = async (page: Page, files: any[], n: number) => {
  await page.locator('#tab-okuma').click();
  await page.locator('#rd-drop input[type=file]').setInputFiles(files);
  await expect(page.locator('#rd-rows tr')).toHaveCount(n, { timeout: 30_000 });
  await expect(page.locator('#kp-status')).toContainText('okundu');
};

test.describe('Optik Okuma hoca incelemesi: okuma', () => {
  test('herkesin aynı şıkkı işaretlediği, soluk ya da tümü karalanmış kâğıt sessizce boş okunmaz', async ({ page }) => {
    await page.goto('/optik-okuma/');
    const r = await page.evaluate(async () => {
      const F = await import('/optik-okuma/form.js'), O = await import('/optik-okuma/logic.js'), K = await import('/optik-okuma/okuyucu.js'), T = await import('/optik-okuma/sablon-okuyucu.js');
      const s = 150 / 25.4;
      const mk = (n: number, marks: number[][], no = '') => {
        const c = F.makeCanvas(Math.round(210 * s), Math.round(297 * s)), x = c.getContext('2d')!; F.drawForm(x, n, 5, 'D', s);
        const m = (q: number[], a: number, r = 1.8) => { x.fillStyle = `rgba(40,42,48,${a})`; x.beginPath(); x.arc(q[0] * s, q[1] * s, r * s, 0, 7); x.fill(); };
        marks.forEach(([q, k, a]) => m(O.bubble(q, k, n), a)); [...no].forEach((d, i) => m(O.digitBubble(i, +d), 0.85, 1.6));
        return c;
      };
      const sum = (o: any) => (o.ok ? o.answers.map((a: any) => (a.pick >= 0 ? 'ABCDE'[a.pick] : a.pick === -2 ? '*' : '.') + (a.st === 'supheli' ? '?' : '')).join('') : o.error);
      const read = (c: any) => sum(O.readPage(K.grayOf(c), c.width, c.height, null));
      const P = (a: number[]) => [a[0] * s, a[1] * s], n = 20, bos = mk(n, []);
      const tpl: any = { id: 1, ad: 'x', tw: bos.width, th: bos.height, isaretler: [[12, 12], [198, 12], [198, 285], [12, 285]].map((m) => ({ x: m[0] * s, y: m[1] * s, a: (7 * s) ** 2 })), alanlar: [{ tur: 'cevap', bas: 1, adet: n, sik: 5, p1: P(O.bubble(0, 0, n)), p2: P(O.bubble(0, 4, n)), p3: P(O.bubble(n - 1, 0, n)) }], imza: T.templateSignature(K.grayOf(bos), bos.width, bos.height) };
      const A = (a: number, m = 20) => Array.from({ length: m }, (_, q) => [q, 0, a]);
      const t = (marks: number[][]) => { const c = mk(n, marks); return sum(T.readWithTemplate(K.grayOf(c), c.width, c.height, tpl)); };
      return { bos: read(bos), solukA: read(mk(n, A(0.12))), hepsiDolu: read(mk(n, Array.from({ length: 100 }, (_, i) => [Math.floor(i / 5), i % 5, 0.8]))), tplA: t(A(0.85)), tplBos: t([]), tplYari: t(Array.from({ length: n }, (_, q) => [q, q < 12 ? 0 : 1 + (q % 4), 0.85])) };
    });
    expect(r.bos).toBe('.'.repeat(20));
    expect(r.solukA).toBe('A?'.repeat(20));
    expect(r.hepsiDolu).toBe('*'.repeat(20));
    expect(r.tplA).toBe('A'.repeat(20));
    expect(r.tplBos).toMatch(/^(\.|[.A-E]\?)+$/); // basılı halka yüzünden kontrole düşen olabilir (şıklı ya da şıksız); kesin cevap okunmaz
    expect(r.tplBos.split('?').length - 1).toBeLessThanOrEqual(4);
    expect(r.tplYari).toBe('A'.repeat(12) + 'BCDEBCDE');
  });
});

test.describe('Optik Okuma hoca incelemesi: hesap (saf işlevler)', () => {
  test('cihaz dosyası, kazanım, anahtar değişikliği, erken uyarı, veli sayfası ve YKS hesapları', async ({ page }) => {
    await page.goto('/optik-okuma/');
    const r = await page.evaluate(async () => {
      const p = '/optik-okuma/kurum/', A = await import(p + 'analiz.js'), AK = await import(p + 'aktar.js'), T = await import(p + 'takip.js'), G = await import(p + 'ogretmen.js'), Y = await import(p + 'yks.js'), D = await import(p + 'dokum.js'), S = await import(p + 'sablon.js');
      const tpl = (id: string): any => { const t = S.tplById(id); return { n: t.n, choices: t.choices, penalty: t.penalty, scoreType: t.puan, sections: t.sections.map((s: any) => ({ name: s[0], from: s[1], to: s[2], code: s[3] })), keyA: 'A'.repeat(t.n), ad: id, sablon: id }; };
      const deneme = (id: string, ad: string, tarih: string, no: string, sinif: string, d: number, ek: any = {}) => { const exam = { ...tpl(id), ad, tarih, ...ek }; return { exam, rows: [{ no, sinif, booklet: '', answers: 'A'.repeat(d) + ' '.repeat(exam.n - d) }].map((q) => ({ ...q, ev: A.evaluate(exam, q, null) })) }; };
      const st = [{ no: '8', ad: 'Sekiz', sinif: '8-A' }, { no: '12', ad: 'Oniki', sinif: '12-A' }];
      const lgs = [deneme('lgs', 'L1', '2026-10-01', '8', '8-A', 80), deneme('lgs', 'L2', '2026-10-15', '8', '8-A', 80)], tyt = deneme('tyt', 'T1', '2026-11-02', '12', '12-A', 100);
      const P = await S.loadParams('lgs'), l = tpl('lgs'), o1 = { ...l, iptal: { A: [1, 2, 3, 4, 5] }, iptalKural: '' };
      const rs = [{ id: 1, no: '1', answers: 'A'.repeat(20).padEnd(90) }, { id: 2, no: '2', answers: ' '.repeat(50) + 'A'.repeat(17).padEnd(40) }];
      const kit: any = deneme('lgs', 'KIT', '2026-12-01', '8', '8-A', 90, { booklet: true, keyB: 'B'.repeat(90) });
      kit.rows.push({ no: '9', sinif: '8-A', booklet: 'A', answers: 'A'.repeat(90), ev: A.evaluate(kit.exam, { booklet: 'A', answers: 'A'.repeat(90) }, null) });
      const fiz: any = { n: 10, keyA: 'A'.repeat(10), penalty: 0, choices: 5, sections: [{ name: 'Fizik', from: 1, to: 10 }], iptal: { A: [1, 2, 3, 4, 5] }, iptalKural: 'olcekle', ad: 'f' }, fr = [{ no: '1', sinif: 'a', answers: ' '.repeat(5) + 'AAAAA' }].map((q) => ({ ...q, ev: A.evaluate(fiz, q) }));
      const ti = { ...tpl('tyt'), iptal: { A: [61, 62, 63, 64] }, iptalKural: 'olcekle' }, te = A.evaluate(ti, { answers: 'A'.repeat(120) }, null);
      const kz = A.outcomesFromRows([['Ders', 'Soru', 'Kazanım', 'Cevap'], ['Türkçe', '1', 'Paragraf', 'A'], ['Türkçe', '2', 'Sözcük', 'B'], ['Matematik', '1', 'Üs', 'C'], ['Matematik', '2', 'Kök', 'D']], 4);
      return {
        dat: AK.parseDat('1 05ABCDE\n1*05ABCDE\n 105ABCDE', [{ kind: 'no', start: 1, len: 4 }, { kind: 'cevap', start: 5, len: 5 }], 5),
        kz: [kz.key, kz.kazanimText, kz.sectionsText], bosluk: A.parseOutcomes('K1\nK2\n\nK4\nK5', 5).list, ayrac: A.parseOutcomes('K1\nK2\n\nK3\nK4\n', 4).list,
        iptalKz: A.outcomeAnalysis({ n: 5, keyA: 'ABCDE', penalty: 0, iptal: { A: [1, 2] }, kazanim: ['X', 'X', 'Y', 'Y', 'Y'] }, [{ no: '1', answers: 'ABCDE', ev: { ok: true } }]).map((x: any) => x.kod),
        kisa: A.evaluate({ n: 40, keyA: 'A'.repeat(40), penalty: 4 }, { answers: 'A'.repeat(20) }, null),
        degisen: T.keyChanges(o1, { ...o1, iptalKural: 'olcekle' }, rs, P).map((c: any) => [c.no, c.eskiSira, c.yeniSira]),
        uyari: T.earlyWarnings([...lgs, tyt], st).map((w: any) => [w.no, w.uyarilar.join()]),
        karisik: T.earlyWarnings([deneme('tyt', 'T', '2026-10-01', '12', '12-A', 90), deneme('ayt-say', 'A', '2026-10-02', '12', '12-A', 70), deneme('ayt-dil', 'D', '2026-10-03', '12', '12-A', 60)], st).flatMap((w: any) => w.uyarilar),
        puansiz: T.earlyWarnings([lgs[0], kit], st)[0].uyarilar,
        veli: G.parentSheet('8', [...lgs, tyt], '8-A').sinavlar.map((x: any) => x.ad), oran: [G.teacherReport(fiz, fr)[0].kurum.oran, G.parentSheet('1', [{ exam: fiz, rows: fr }], 'a').dersler[0].ort],
        yks: [Y.netsByCode(te), Y.combineSessions([{ no: '?1#a', eslesmedi: true, ev: te }], [], { olcek: { min: 100, max: 500 }, tyt: { taban: 100, dersler: [] }, ayt: { alanlar: {}, tyt_payi: 0.4 } }).length],
        dokum: D.breakdown({ n: 2, booklet: true, sections: [], kazanim: ['K1', 'K2'], keyA: 'AB', keyB: 'BA' }, { booklet: 'B', key: 'BA', answers: 'AA' }).map((x: any) => x.kazanim),
        ort: A.averages([{ ev: { ok: true, net: 80, secs: [] } }, { eslesmedi: true, ev: { ok: true, net: 10, secs: [] } }]).net,
      };
    });
    expect(r.dat.list.map((x: any) => x.no)).toEqual(['105']);
    expect(r.dat.errors).toHaveLength(2);
    expect(r.kz).toEqual(['ABCD', '1: Paragraf\n2: Sözcük\n3: Üs\n4: Kök', 'Türkçe 1-2\nMatematik 3-4']);
    expect(r.bosluk).toEqual(['K1', 'K2', '', 'K4', 'K5']);
    expect(r.ayrac).toEqual(['K1', 'K2', 'K3', 'K4']);
    expect(r.iptalKz).toEqual(['Y']);
    expect(r.kisa).toMatchObject({ D: 20, B: 20, cnt: 40, net: 20 });
    expect(r.degisen.sort()).toEqual([['1', 2, 1], ['2', 1, 2]]); // netler aynı, puan ve sıra değişti
    expect(r.uyari.find((u: any) => u[0] === '8')?.[1] ?? '').not.toContain('girmedi');
    expect(r.karisik.join()).not.toContain('düşüyor');
    expect(r.puansiz.join()).toContain('puanlanamadı');
    expect(r.veli).toEqual(['L1', 'L2']);
    expect(r.oran).toEqual([1, 1]);
    expect(Object.values(r.yks[0] as any).reduce((a: any, b: any) => a + b, 0)).toBeCloseTo(120, 6);
    expect(r.yks[1]).toBe(0);
    expect(r.dokum).toEqual(['', '']);
    expect(r.ort).toBe(80);
  });
});

test.describe('Optik Okuma hoca incelemesi: kurum paneli', () => {
  test('Sonuçlar sekmesinde düzeltilen ya da silinen sonuç, sonraki kontrol kararıyla geri gelmez', async ({ page }) => {
    await panel(page, { ogrenci: [ELIF, MERT], sinav: [exam(1, 'Birinci')] });
    await oku(page, [png('a.png', await sheet(page, { seed: 71, no: '101', dbl: 5 }))], 1);
    await page.locator('#tab-sonuc').click();
    await page.getByRole('button', { name: 'Düzelt: Elif Kaya' }).click();
    await page.locator('#rs-rows select').first().selectOption('102');
    await page.locator('#rs-rows').getByRole('button', { name: 'Kaydet' }).click();
    await expect(page.locator('#kp-status')).toContainText('Sonuç düzeltildi');
    await page.locator('#tab-okuma').click();
    await expect(page.locator('#rd-rows tr').first()).toContainText('Mert Yıldız');
    await page.locator('#rd-review').click();
    await expect(page.locator('#rd-review-panel')).toHaveAttribute('aria-busy', 'false'); // soru çizilmeden karar alınmaz
    await page.keyboard.press('b');
    await expect(page.locator('#rd-rv-info')).toContainText('Kuyruk boş');
    let rs = await all(page, 'sonuc');
    expect(rs.map((r) => [r.no, r.answers[5]])).toEqual([['102', 'B']]);
    // sil, sonra okuma ekranındaki kararı geri al: silinen sonuç dirilmez
    await page.locator('#tab-sonuc').click();
    const del = page.getByRole('button', { name: 'Sil: Mert Yıldız' });
    await del.click(); await del.click();
    await expect(page.locator('#kp-status')).toContainText('sonucu silindi');
    await page.locator('#tab-okuma').click();
    await page.getByRole('button', { name: 'Geri al' }).click();
    await expect(page.locator('#rd-rows tr').first()).toContainText('sonucu silindi');
    rs = await all(page, 'sonuc');
    expect(rs).toHaveLength(0);
  });

  test('aynı yığında aynı numarayı kodlamış iki kâğıt, cevapları aynı olsa da birbirini silmez', async ({ page }) => {
    await panel(page, { ogrenci: [ELIF, MERT], sinav: [exam(1, 'Birinci')] });
    const s = await sheet(page, { seed: 5, no: '101' });
    await oku(page, [png('a.png', s), png('b.png', s)], 2);
    await expect(page.locator('#rd-rows tr').nth(1)).toContainText('Numara çakışması');
    await page.locator('#rd-rows select').selectOption('102');
    await expect.poll(async () => (await all(page, 'sonuc')).map((r) => r.no).sort()).toEqual(['101', '102']);
    // aynı dosya sonradan yeniden okunursa yine "tekrar okundu" sayılır
    await oku(page, [png('a.png', s)], 3);
    await expect(page.locator('#rd-rows tr').nth(2)).toContainText('Tekrar okundu');
    expect(await all(page, 'sonuc')).toHaveLength(2);
  });

  test('başka sınavın kâğıdı Sonuçlar\'da uyarı verir, onaylanınca kapanır; verilen onay yeni sorunu kapsamaz', async ({ page }) => {
    await panel(page, { ogrenci: [ELIF, MERT], sinav: [exam(1, 'Birinci')], sonuc: [{ sinavId: 1, no: '101', answers: KEY, kontrol: 0, sinavUyari: 'baska' }, { sinavId: 1, no: '102', answers: KEY, kontrol: 0 }] });
    await page.locator('#tab-sonuc').click();
    await expect(page.locator('#rs-warn-text')).toContainText('1 kâğıt bu sınava ait olmayabilir: 101 (başka sınavın formu)');
    const karne = page.getByRole('button', { name: 'Karne: Elif Kaya' });
    await karne.click();
    await expect(karne).toContainText('Kâğıt bu sınava ait olmayabilir');
    await page.locator('#rs-csv').click();
    await expect(page.locator('#kp-error')).toContainText('bir kez daha basın');
    await Promise.all([page.waitForEvent('download'), page.locator('#rs-csv').click()]);
    // yeni bir sorun çıkınca onay geçersizleşir
    await page.evaluate(async () => { const DB = await import('/optik-okuma/kurum/db.js'); await DB.put('sonuc', { sinavId: 1, no: '999', answers: 'A'.repeat(40), kontrol: 2 }); });
    await page.locator('#rs-sort').selectOption('no');
    await expect(page.locator('#rs-rows tr')).toHaveCount(3);
    await page.locator('#rs-csv').click();
    await expect(page.locator('#kp-error')).toContainText('1 sonuç kayıtsız numarada');
    await page.getByRole('button', { name: 'Düzelt: Elif Kaya' }).click();
    await page.getByLabel('Kâğıda baktım, bu sınava ait').check();
    await page.locator('#rs-rows').getByRole('button', { name: 'Kaydet' }).click();
    await expect(page.locator('#rs-warn-text')).not.toContainText('bu sınava ait olmayabilir');
  });

  test('numara başka öğrenciye geçerken sorulur; öğrenci istenirse bütün kayıtlarıyla silinir', async ({ page }) => {
    const yk = { id: 'yoklama:abc123', kod: 'abc123', sinif: '12-A', tarih: '2026-12-01', nos: ['101', '102'], durum: { 101: 'Y' }, okunan: [0] };
    await panel(page, { ogrenci: [ELIF, MERT], sinav: [exam(1, 'Birinci', { yaziliPuan: { 101: [5], 102: [6] } })], sonuc: [{ sinavId: 1, no: '101', answers: KEY }, { sinavId: 1, no: '102', answers: KEY }], ayar: [yk] });
    const sil = async (ad: string, kabul: boolean) => { page.once('dialog', (d) => (kabul ? d.accept() : d.dismiss())); const b = page.getByRole('button', { name: `${ad} sil`, exact: true }); await b.click(); await b.click(); await expect(page.locator('#kp-status')).toContainText('silindi'); };
    await sil('Mert Yıldız', false);
    expect(await all(page, 'sonuc')).toHaveLength(2);
    // silinen öğrencinin numarası yeni öğrenciye verilirken eski sonuçlar için sorulur
    await page.locator('#st-no').fill('102'); await page.locator('#st-ad').fill('Can Demir');
    page.once('dialog', (d) => { expect(d.message()).toContain('silinmiş öğrenci → Can Demir (1 sonuç)'); d.dismiss(); });
    await page.locator('#st-save').click();
    await expect.poll(async () => (await all(page, 'ogrenci')).length).toBe(1);
    // dosyadan gelen listede bilinen numaraya bambaşka ad gelirse sorulur
    let sorulan = '';
    page.once('dialog', (d) => { sorulan = d.message(); d.dismiss(); });
    await page.locator('#st-file').setInputFiles({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('No;Ad Soyad;Sınıf\n101;Zeynep Arı;12-A\n') });
    await expect(page.locator('#st-import-info')).toContainText('Liste alınmadı');
    expect(sorulan).toContain('Elif Kaya → Zeynep Arı');
    await sil('Elif Kaya', true);
    await expect(page.locator('#kp-status')).toContainText('bütün kayıtlarıyla silindi');
    expect((await all(page, 'sonuc')).map((r) => r.no)).toEqual(['102']);
    expect((await all(page, 'sinav'))[0].yaziliPuan).toEqual({ 102: [6] });
    expect((await all(page, 'ayar')).find((r) => r.id === yk.id)).toMatchObject({ nos: ['–', '102'], durum: {} });
  });

  test('başka sekmede düzeltilen anahtar, eski formun kaydıyla geri alınmaz', async ({ page }) => {
    await panel(page, { ogrenci: [ELIF], sinav: [exam(1, 'Birinci')], sonuc: [{ sinavId: 1, no: '101', answers: KEY }] });
    await page.locator('#tab-sinav').click();
    await page.locator('#ex-rows').getByRole('button', { name: 'Düzenle' }).click();
    const yeni = 'B' + KEY.slice(1);
    await page.evaluate(async (k) => { const DB = await import('/optik-okuma/kurum/db.js'); await DB.put('sinav', { ...(await DB.get('sinav', 1)), keyA: k, salon: { salonlar: [], atama: {} } }); }, yeni);
    await page.locator('#ex-ad').fill('Birinci deneme');
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-error')).toContainText('başka bir sekmede değiştirilmiş');
    expect((await all(page, 'sinav'))[0]).toMatchObject({ ad: 'Birinci', keyA: yeni });
    await page.locator('#ex-rows').getByRole('button', { name: 'Düzenle' }).click();
    await expect(page.locator('#ex-keyA')).toHaveValue(yeni);
    await page.locator('#ex-ad').fill('Birinci deneme');
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('kaydedildi');
    expect((await all(page, 'sinav'))[0]).toMatchObject({ ad: 'Birinci deneme', keyA: yeni, salon: { atama: {} } });
  });

  test('CSV\'de formül gibi başlayan ad etkisizleştirilir; nete göre sıralama nete göre dizer', async ({ page }) => {
    const X = exam(1, 'Birinci', { sections: [] });
    await panel(page, { ogrenci: [{ ...ELIF, ad: '=1+1' }, MERT], sinav: [X], sonuc: [{ sinavId: 1, no: '101', answers: KEY.slice(0, 20).padEnd(40) }, { sinavId: 1, no: '102', answers: KEY }] });
    await page.locator('#tab-sonuc').click();
    await expect(page.locator('#rs-rows tr').first()).toContainText('Mert Yıldız');
    const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#rs-csv').click()]);
    const csv = readFileSync((await d.path())!, 'utf8');
    expect(csv).toContain(";'=1+1;");
  });

  test('yazılı puan girilirken ekran yenilenirse yazılan puan ve imleç kaybolmaz', async ({ page }) => {
    const X = exam(1, 'Yazılı', { yazili: [{ ad: '1. soru', max: 20 }, { ad: '2. soru', max: 30 }] });
    await panel(page, { ogrenci: [ELIF, MERT], sinav: [X], sonuc: [{ sinavId: 1, no: '101', answers: KEY }, { sinavId: 1, no: '102', answers: KEY }] });
    await page.locator('#tab-sonuc').click();
    const row = (ad: string) => page.locator('#yz-rows tr', { hasText: ad }).locator('input');
    const redraw = async () => {
      await page.locator('#yz-rows').evaluate((tb) => { (tb.firstElementChild as any).dataset.eski = '1'; window.dispatchEvent(new CustomEvent('kp-reload')); });
      await expect(page.locator('#yz-rows tr[data-eski]')).toHaveCount(0);
    };
    await expect(row('Elif')).toHaveCount(2);
    // yarım yazılmış puan yenilemeden sonra durur, yazmaya kaldığı yerden devam edilir
    await row('Elif').first().click(); await page.keyboard.type('1');
    await redraw();
    await expect(row('Elif').first()).toBeFocused(); await expect(row('Elif').first()).toHaveValue('1');
    await page.keyboard.type('5');
    await redraw();
    await page.keyboard.press('Tab'); // yeniden çizilen hücreden çıkınca da kaydedilir
    await expect.poll(async () => (await all(page, 'sinav'))[0].yaziliPuan).toEqual({ 101: [15, null] });
    // kayıt ile yenileme aynı anda: ekranda eski puan kalmaz
    for (let i = 1; i <= 8; i++) {
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('kp-reload')));
      await page.waitForTimeout(40 + i * 3);
      await row('Mert').first().fill(String(i)); await row('Mert').first().press('Enter');
      await row('Mert').nth(1).fill(String(i + 10)); await row('Mert').nth(1).press('Tab');
      await expect.poll(async () => (await all(page, 'sinav'))[0].yaziliPuan[102]).toEqual([i, i + 10]);
      await expect(row('Mert').first()).toHaveValue(String(i)); await expect(row('Mert').nth(1)).toHaveValue(String(i + 10));
      await expect(page.locator('#yz-rows tr', { hasText: 'Mert' }).locator('td').last()).toHaveText(String(50 + 2 * i + 10));
    }
  });
});
