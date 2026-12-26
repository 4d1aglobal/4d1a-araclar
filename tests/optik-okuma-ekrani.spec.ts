// Kurum panelinin Okuma sekmesi: ilerleme, durdurma, sıra, yanlış sınav uyarısı, kontrol kuyruğu ve kamera ekranı.
// Kâğıtlar yapaydır; gerçek kalem ve tarayıcı doğrulaması değildir.
import { test, expect, Page } from '@playwright/test';

const KEY = 'ABCDEEDCBAABCDEEDCBAABCDEEDCBAABCDEEDCBA'; // 40 soru
const KEY_B = [...KEY].reverse().join('').replace(/A/g, 'C');
const png = (name: string, buffer: Buffer) => ({ name, mimeType: 'image/png', buffer });
const OGR = [['101', 'Ahmet Aydın'], ['102', 'Elif Kaya'], ['103', 'Mert Şahin'], ['104', 'Zeynep Arslan']].map(([no, ad]) => ({ no, ad, sinif: '12-A', veliTel: '' }));
const exam = (id: number, ad: string, x: any = {}) => ({ id, ad, tarih: `2026-12-0${id}`, sablon: 'serbest', n: 40, choices: 5, penalty: 4, booklet: false, books: 2, keyA: KEY, sections: [], kazanim: [], ...x });

/** Kâğıtları tek sayfa yüklemesinde üretir. */
const sheets = (page: Page, list: any[]) => page.evaluate(async ([l, key]: any) => {
  const F = await import('/optik-okuma/form.js');
  return l.map((o: any) => F.sample(o.n || 40, 5, key, o.seed, o).canvas.toDataURL('image/png').split(',')[1]);
}, [list, KEY]).then((l: string[]) => l.map((b) => Buffer.from(b, 'base64')));
async function panel(page: Page, sinav: any[], sonuc: any[] = []) {
  await page.goto('/optik-okuma/kurum/');
  await page.evaluate(async (d: any) => {
    const DB = await import('/optik-okuma/kurum/db.js');
    await DB.wipe(); for (const k in d) if (d[k].length) await DB.putMany(k, d[k]);
  }, { ogrenci: OGR, sinav, sonuc });
  await page.reload();
  await expect(page.locator('#st-count')).toContainText('toplam 4');
  await page.locator('#tab-okuma').click();
}
const all = (page: Page): Promise<any[]> => page.evaluate(async () => (await import('/optik-okuma/kurum/db.js')).all('sonuc'));
const birak = (page: Page, files: any[]) => page.locator('#rd-drop input[type=file]').setInputFiles(files);

test.describe('Optik Okuma kurum paneli: okuma ekranı', () => {
  test('kitapçık türü okunamayan kâğıt kuyrukta kitapçık düğmeleriyle karara bağlanır', async ({ page }) => {
    const errors: string[] = []; page.on('pageerror', (e) => errors.push(String(e)));
    await panel(page, [exam(1, 'Kitapçıklı', { booklet: true, keyB: KEY_B })]);
    const [a] = await sheets(page, [{ seed: 5, no: '101', booklet: true }]);
    await birak(page, [png('a.png', a)]);
    await expect(page.locator('#rd-rows tr')).toContainText('kitapçık türü okunamadı', { timeout: 30_000 });
    await expect(page.locator('#rd-badge')).toHaveText('1');
    await page.locator('#rd-review').click();
    await expect(page.locator('#rd-rv-info')).toContainText('öneri: A');
    await page.locator('#rd-rv-buttons').getByRole('button', { name: 'A', exact: true }).click();
    await expect(page.locator('#rd-rv-info')).toContainText('Kuyruk boş');
    await expect.poll(async () => (await all(page))[0].booklet).toBe('A');
    await expect(page.locator('#rd-badge')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('öğrenci aramada kendiliğinden seçim yok: boş Enter kâğıdı listenin başındaki öğrenciye yazmaz', async ({ page }) => {
    await panel(page, [exam(1, 'Deneme')]);
    const [a, b] = await sheets(page, [{ seed: 5, no: '105', name: 'Mert' }, { seed: 6, no: '101' }]);
    await birak(page, [png('b.png', b), png('a.png', a)]); // ada göre sıralanır
    await expect(page.locator('#rd-rows tr')).toHaveCount(2, { timeout: 30_000 });
    await expect(page.locator('#rd-rows tr').first()).toContainText('a.png');
    await expect(page.locator('#rd-review')).toBeVisible();
    await page.locator('#rd-review').click();
    await expect(page.locator('#rd-rv-search')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#kp-error')).toContainText('Önce listeden öğrenciyi seçin');
    expect((await all(page)).map((r) => r.no).sort()).toEqual(['101', '105']);
    // numarası benzeyenler önce, kâğıdı zaten okunmuş öğrenci en sonda
    await expect(page.locator('#rd-rv-list optgroup').first()).toHaveAttribute('label', 'Numarası benzeyenler');
    await expect(page.locator('#rd-rv-list optgroup').last()).toHaveAttribute('label', 'Bu sınavda kâğıdı kayıtlı olanlar');
    await expect(page.locator('#rd-rv-list optgroup').last().locator('option')).toHaveText([/Ahmet Aydın/]);
    // Türkçe harf kullanmadan ve ad soyad sırası değişik aranabilir
    await page.keyboard.type('sahin mert'); await page.keyboard.press('Enter');
    await expect.poll(async () => (await all(page)).map((r) => r.no).sort()).toEqual(['101', '103']);
    await expect(page.locator('#rd-rows select')).toHaveCount(0);
  });

  test('yanlış sınav uyarısı; okuma silinince yerine yazılan eski sonuç geri gelir ve doğru sınav seçilir', async ({ page }) => {
    const [ilk, ...yirmi] = await (async () => { await page.goto('/optik-okuma/kurum/'); return sheets(page, [{ seed: 9, no: '104' }, ...[1, 2, 3].map((i) => ({ seed: i, no: `10${i}`, n: 20 }))]); })();
    await panel(page, [exam(1, 'Yirmilik', { n: 20, keyA: KEY.slice(0, 20) }), exam(2, 'Kırklık')]);
    await birak(page, [png('ilk.png', ilk)]);
    await expect(page.locator('#kp-status')).toContainText('1 sayfa okundu', { timeout: 30_000 });
    const once = (await all(page))[0];
    await expect(page.locator('#rd-wrong')).toBeHidden();
    await birak(page, [png('0.png', ilk), ...yirmi.map((b, i) => png(`${i + 1}.png`, b))]);
    await expect(page.locator('#rd-rows tr')).toHaveCount(5, { timeout: 30_000 });
    await expect(page.locator('#rd-wrong')).toContainText('4 kâğıdın 3 tanesi "Kırklık" sınavına uymuyor (kâğıt 20, sınav 40 soruluk)');
    const sec = page.locator('#rd-wrong-acts button'); await expect(sec).toBeEnabled();
    await expect(sec).toHaveText('Bu okumayı sil, "Yirmilik" sınavını seç');
    await sec.click(); expect(await all(page)).toHaveLength(4); // ilk basış yalnızca sorar
    await sec.click();
    await expect(page.locator('#rd-exam')).toHaveValue('1');
    const rs = await all(page); expect(rs).toHaveLength(1);
    expect(rs[0]).toMatchObject({ id: once.id, no: '104', kaynak: 'ilk.png', answers: once.answers });
    await expect(page.locator('#rd-rows tr')).toHaveCount(1);
  });

  test('okuma durdurulur; okuma sürerken bırakılan dosya kaybolmaz, sıraya girer', async ({ page }) => {
    await panel(page, [exam(1, 'Deneme')]);
    const l = await sheets(page, [101, 102, 103, 104].map((no, i) => ({ seed: i + 1, no: String(no) })));
    await birak(page, l.slice(0, 3).map((b, i) => png(`${i}.png`, b)));
    await birak(page, [png('son.png', l[3])]);
    await expect(page.locator('#kp-status')).toContainText('sıraya alındı');
    await expect(page.locator('#rd-rows tr')).toHaveCount(4, { timeout: 30_000 });
    await expect(page.locator('#rd-stop')).toBeHidden({ timeout: 30_000 });
    expect(await all(page)).toHaveLength(4);
    // durdurma: süren kâğıt biter, kalanlar okunmaz
    await birak(page, Array.from({ length: 12 }, (_, i) => png(`t${String(i).padStart(2, '0')}.png`, l[i % 4])));
    await expect(page.locator('#rd-progress')).toContainText('/12 dosya');
    await birak(page, [png('sirada.png', l[0])]);
    await page.locator('#rd-stop').click();
    await expect(page.locator('#kp-status')).toContainText('Okuma durduruldu', { timeout: 30_000 });
    await expect(page.locator('#kp-error')).toContainText('Okunmayan 1 dosya: sirada.png ("Deneme")');
    expect(await page.locator('#rd-rows tr').count()).toBeLessThan(16);
    await expect(page.locator('#rd-bridge')).toBeEnabled();
  });

  test('deneme hakkı biterse sıradaki dosyaların okunmadığı adlarıyla yazılır', async ({ page }) => {
    await panel(page, [exam(1, 'Bir')]);
    await page.evaluate(() => localStorage.setItem('optik-deneme', '98')); await page.reload(); await page.locator('#tab-okuma').click();
    const l = await sheets(page, [101, 102, 103, 104].map((no, i) => ({ seed: i + 1, no: String(no) })));
    await birak(page, l.slice(0, 2).map((b, i) => png(`${i}.png`, b)));
    await birak(page, [png('uc.png', l[2])]); await birak(page, [png('dort.png', l[3])]);
    await expect(page.locator('#kp-error')).toContainText('Okunmayan 2 dosya: uc.png ("Bir"), dort.png ("Bir")', { timeout: 30_000 });
    await expect(page.locator('#kp-error')).toContainText('ücretsiz deneme bitti');
    expect(await all(page)).toHaveLength(2);
  });

  test('okunamayan sayfanın nedeni ve görüntüsü listede; süzgeç yalnız sorunluları gösterir; kutu dışına bırakılan dosya da okunur', async ({ page }) => {
    await panel(page, [exam(1, 'Deneme')], [{ sinavId: 1, no: '104', booklet: '', answers: 'A'.repeat(40), kontrol: 2, tarih: '2026-12-01T00:00:00Z' }]);
    await expect(page.locator('#rd-old')).toContainText('1 kâğıt hâlâ kontrol bekliyor');
    const [a] = await sheets(page, [{ seed: 3, no: '102' }]);
    await page.evaluate(async (b64) => {
      const c = document.createElement('canvas'); c.width = 600; c.height = 800; const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 800);
      const bos = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png')), iyi = await (await fetch(`data:image/png;base64,${b64}`)).blob();
      const dt = new DataTransfer(); dt.items.add(new File([bos], 'bos.png', { type: 'image/png' })); dt.items.add(new File([iyi], 'a.png', { type: 'image/png' }));
      const e = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }); document.querySelector('#rd-exam')!.dispatchEvent(e);
      if (!e.defaultPrevented) throw new Error('tarayıcı dosyayı açardı');
    }, a.toString('base64'));
    await expect(page.locator('#rd-rows tr')).toHaveCount(2, { timeout: 30_000 });
    const bos = page.locator('#rd-rows tr').nth(1);
    await expect(bos).toContainText('Okunamadı: Köşe işaretleri bulunamadı');
    await page.locator('#rd-only').check();
    await expect(page.locator('#rd-rows tr').nth(0)).toBeHidden(); await expect(bos).toBeVisible();
    await bos.getByRole('button', { name: 'bos.png' }).click();
    await expect(page.locator('#rd-paper')).toBeVisible();
    await expect(page.locator('#rd-paper-why')).toContainText('Köşe işaretleri');
    await page.locator('#rd-paper-close').click();
    await page.locator('#rd-done').click();
    await expect(page.locator('#p-sonuc')).toBeVisible();
  });

  test('kontrol kuyruğunda art arda hızlı basılan tuşların hepsi kaydedilir', async ({ page }) => {
    await panel(page, [exam(1, 'Deneme')]);
    const [a] = await sheets(page, [{ seed: 4, no: '101', dbl: 5, faint: 9 }]);
    await birak(page, [png('a.png', a)]);
    await expect(page.locator('#rd-review')).toHaveText('Şüphelileri kontrol et (2)', { timeout: 30_000 });
    await page.locator('#rd-review').click();
    await expect(page.locator('#rd-rv-info')).toContainText('6. soru');
    await page.evaluate(() => { for (const key of ['B', 'D']) document.getElementById('rd-review-panel')!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); });
    await expect(page.locator('#rd-rv-info')).toContainText('Kuyruk boş. 2 karar verildi');
    await page.locator('#tab-sonuc').click();
    await expect(page.locator('#rs-rows tr')).toHaveCount(1);
    await expect(page.locator('#rs-warn')).toBeHidden();
    const r = (await all(page))[0]; expect([r.kontrol, r.answers[5], r.answers[9]]).toEqual([0, 'B', 'D']);
  });

  test('aynı dosya yeniden okutulunca elle yapılan numara, kitapçık ve cevap düzeltmesi korunur', async ({ page }) => {
    await panel(page, [exam(1, 'Kitapçıklı', { booklet: true, keyB: KEY_B })]);
    const [mert, egik, elif] = await sheets(page, [{ seed: 5, no: '102', booklet: 'A', dbl: 5 }, { seed: 5, no: '102', booklet: 'A', dbl: 5, rot: 0.6 }, { seed: 8, no: '102', booklet: 'A' }]);
    await birak(page, [png('mert.png', mert)]);
    await expect(page.locator('#rd-review')).toBeVisible({ timeout: 30_000 });
    await page.locator('#rd-review').click();
    await page.locator('#rd-rv-buttons').getByRole('button', { name: 'E', exact: true }).click();
    await expect(page.locator('#rd-rv-info')).toContainText('Kuyruk boş');
    // Sonuçlar sekmesindeki "Düzelt" yerine kayıt aynı alanlarla değiştirilir
    await page.evaluate(async () => {
      const DB = await import('/optik-okuma/kurum/db.js'), [r] = await DB.all('sonuc');
      await DB.put('sonuc', { ...r, no: '103', booklet: 'B', duzeltme: new Date().toISOString() });
    });
    await page.reload(); await page.locator('#tab-okuma').click();
    // düzeltmeden sonra 102 numarasının asıl kâğıdı gelir; Mert'in dosyası yeniden bırakılınca onun üzerine yazılmaz
    await birak(page, [png('elif.png', elif)]);
    await expect(page.locator('#rd-rows tr')).toHaveCount(1, { timeout: 30_000 });
    await birak(page, [png('mert.png', mert)]);
    await expect(page.locator('#rd-rows tr').nth(1)).toContainText('elle yapılan düzeltme korundu', { timeout: 30_000 });
    await expect(page.locator('#rd-rows tr').nth(1)).toContainText('Mert Şahin');
    const kayit = async () => (await all(page)).map((r) => [r.no, r.booklet, r.kaynak, r.answers[5]]).sort();
    const son = await kayit();
    expect(son.map((r) => r.slice(0, 3))).toEqual([['102', 'A', 'elif.png'], ['103', 'B', 'mert.png']]);
    expect(son[1][3]).toBe('E');
    expect((await all(page)).find((r) => r.no === '103').duzeltme).toBeTruthy();
    // aynı kâğıt tarayıcıdan bir kez daha geçince (görüntüsü farklı) yine Mert'in kaydı güncellenir
    await birak(page, [png('egik.png', egik)]);
    await expect(page.locator('#rd-rows tr')).toHaveCount(3, { timeout: 30_000 });
    await expect(page.locator('#rd-rows tr').nth(2)).toContainText('elle yapılan düzeltme korundu');
    expect((await kayit()).map((r) => r.slice(0, 3))).toEqual([['102', 'A', 'elif.png'], ['103', 'B', 'egik.png']]);
    expect((await kayit())[1][3]).toBe('E');
  });

  test('aynı numarayı kodlamış tam puanlı iki kâğıt ayrı ayrı bırakılsa da ikincisi sorulur', async ({ page }) => {
    // aynı cevapları taşıyan, görüntüsü farklı iki kâğıt; anahtar bu cevaplardan alınır
    await page.goto('/optik-okuma/kurum/');
    const { l, key } = await page.evaluate(async (k) => {
      const F = await import('/optik-okuma/form.js'), s = [{}, { rot: 0.6 }].map((o) => F.sample(40, 5, k, 5, { no: '101', ...o }));
      return { l: s.map((x: any) => x.canvas.toDataURL('image/png').split(',')[1]), key: s[0].truth.map((x: number) => 'ABCDE'[x] || 'A').join('') };
    }, KEY);
    const [a, b] = l.map((x) => Buffer.from(x, 'base64'));
    await panel(page, [exam(1, 'Deneme', { keyA: key })]);
    await birak(page, [png('a.png', a)]);
    await expect(page.locator('#rd-rows tr')).toHaveCount(1, { timeout: 30_000 });
    await birak(page, [png('b.png', b)]);
    await expect(page.locator('#rd-rows tr').nth(1)).toContainText('Numara çakışması', { timeout: 30_000 });
    expect((await all(page)).map((r) => [r.no, r.kaynak])).toEqual([['101', 'a.png']]);
  });

  test('basılı tutulan tuş ve çift tıklama yalnızca ekrandaki soruya karar verir', async ({ page }) => {
    await panel(page, [exam(1, 'Deneme')]);
    const [a] = await sheets(page, [{ seed: 4, no: '101', dbl: 5, faint: 9 }]);
    await birak(page, [png('a.png', a)]);
    await expect(page.locator('#rd-review')).toHaveText('Şüphelileri kontrol et (2)', { timeout: 30_000 });
    await page.locator('#rd-review').click();
    await expect(page.locator('#rd-rv-buttons').getByRole('button', { name: 'B', exact: true })).toBeEnabled();
    await page.evaluate(() => { for (let i = 0; i < 6; i++) document.getElementById('rd-review-panel')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'B', repeat: i > 0, bubbles: true })); });
    await expect(page.locator('#rd-rv-info')).toContainText('1 karar kaldı');
    await page.locator('#rd-rv-buttons').getByRole('button', { name: 'Geri al' }).click();
    await expect(page.locator('#rd-rv-info')).toContainText('6. soru');
    await page.waitForTimeout(500);
    await page.locator('#rd-rv-buttons').getByRole('button', { name: 'C', exact: true }).dblclick();
    await expect(page.locator('#rd-rv-info')).toContainText('1 karar kaldı');
    await expect.poll(async () => (await all(page))[0].answers[5]).toBe('C');
  });

  test('kontrol kuyruğunda basılı tutulan tuş ve çift tıklama sıradaki soruyu karara bağlamaz', async ({ page }) => {
    await panel(page, [exam(1, 'Deneme')]);
    const [a] = await sheets(page, [{ seed: 4, no: '101', dbl: 5, faint: 9 }]);
    await birak(page, [png('a.png', a)]);
    await expect(page.locator('#rd-review')).toHaveText('Şüphelileri kontrol et (2)', { timeout: 30_000 });
    await page.locator('#rd-review').click();
    const info = page.locator('#rd-rv-info');
    await expect(info).toContainText('2 karar kaldı');
    await page.waitForTimeout(300); // satır çizilsin
    await page.keyboard.down('b');
    for (let i = 0; i < 6; i++) { await page.waitForTimeout(40); await page.keyboard.down('b'); }
    await page.keyboard.up('b');
    await expect(info).toContainText('1 karar kaldı');
    await page.keyboard.press('ArrowLeft');
    await expect(info).toContainText('2 karar kaldı');
    await page.locator('#rd-rv-buttons').getByRole('button', { name: 'C', exact: true }).dblclick({ delay: 40 });
    await page.waitForTimeout(300);
    await expect(info).toContainText('1 karar kaldı');
  });

  test('sınav yokken yönlendirir; başka sekmeye geçince kamera kapanır', async ({ page }) => {
    await panel(page, []);
    await expect(page.locator('#rd-noexam')).toBeVisible(); await expect(page.locator('#rd-drop')).toBeHidden();
    await page.locator('#rd-new-exam').click();
    await expect(page.locator('#p-sinav')).toBeVisible();
    await panel(page, [exam(1, 'Deneme')]);
    await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 640; c.height = 480; c.getContext('2d')!.fillRect(0, 0, 640, 480);
      const st = c.captureStream(5); (window as any).akis = st; Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => st } });
    });
    await page.locator('#rd-camera').click();
    await expect(page.locator('#rd-camera-state')).toContainText('dört köşesi');
    await expect(page.locator('#rd-camera')).toHaveText('Kamerayı kapat');
    await page.locator('#tab-sonuc').click();
    expect(await page.evaluate(() => (window as any).akis.getTracks()[0].readyState)).toBe('ended');
    await page.locator('#tab-okuma').click();
    await expect(page.locator('#rd-camera-box')).toBeHidden();
  });
});
