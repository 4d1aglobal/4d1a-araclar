// Kurum yazılımına dosya düzeni (tablo, kayıtlı düzenler, FMT'den çıkarma) ve öğrenci listesini başka yazılımdan alma.
import { test, expect, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { trackExternalRequests } from './helpers';

const KEY = 'ABCDEEDCBAABCDEEDCBAABCDEEDCBAABCDEEDCBA'; // 40 soru
const file = (name: string, text: string | Buffer) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text as any) });
const LISTE = 'No;Ad Soyad;Sınıf\n101;Elif Kaya;12-A\n1042;Mert Can Yıldız;12-A\n';

async function sonuclar(page: Page) {
  await page.goto('/optik-okuma/kurum/');
  await page.locator('#st-file').setInputFiles(file('l.csv', LISTE));
  await expect(page.locator('#st-import-info')).toContainText('2 öğrenci eklendi');
  await page.locator('#tab-sinav').click(); await page.locator('#ex-new').click();
  await page.locator('#ex-ad').fill('Deneme 1'); await page.locator('#ex-tarih').fill('2026-12-01'); await page.locator('#ex-n').fill('40');
  await page.locator('#ex-penalty').selectOption('4'); await page.locator('#ex-sections').fill('Türkçe 1-20\nMatematik 21-40'); await page.locator('#ex-keyA').fill(KEY);
  await page.locator('#ex-form button[type=submit]').click(); await expect(page.locator('#kp-status')).toContainText('kaydedildi');
  await page.locator('#tab-aktar').click();
  await page.locator('#im-def').fill('NO 1 6\nTÜRKÇE 7 20\nMATEMATİK 27 20');
  // 1042: 1. soru yanlış, 2. soru boş, 3. soru çift işaret
  await page.locator('#im-file').setInputFiles(file('o.dat', [`000101${KEY}`, `001042B *${KEY.slice(3)}`].join('\r\n')));
  await page.locator('#im-run').click(); await expect(page.locator('#kp-status')).toContainText('2 sonuç');
}
async function indir(page: Page, id = '#rs-txt') {
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator(id).click()]);
  return readFileSync((await d.path())!);
}

test.describe('Kurum yazılımına aktarım', () => {
  test('düzen tablodan kurulur, adıyla kaydedilir, yeniden açılışta ve başka bilgisayarda kullanılır', async ({ page, browser }) => {
    const external = trackExternalRequests(page), errors: string[] = []; page.on('pageerror', (e) => errors.push(String(e)));
    await sonuclar(page);
    await page.locator('#tab-sonuc').click(); await page.locator('#rs-sort').selectOption('no'); await page.locator('#rs-fixed').click();
    await expect(page.locator('#ak-fields tr')).toHaveCount(5);
    await expect(page.locator('#ak-fields tr').nth(1).locator('td').nth(2)).toHaveText('7–26');
    // sığmayan numara kesilmez, dosya verilmez
    await page.locator('#rs-layout').fill('no:3\nders2');
    await expect(page.locator('#rs-layout-info')).toContainText('Genişliği artırın');
    await page.locator('#rs-txt').click(); await expect(page.locator('#kp-error')).toContainText('Dosya hazırlanmadı');
    // tablo: genişlik düzelt, alan ekle, sırala
    await page.locator('#ak-fields tr').nth(0).locator('input').fill('5'); await page.locator('#ak-fields tr').nth(0).locator('input').blur();
    await expect(page.locator('#rs-layout')).toHaveValue('no:5\nders2');
    await page.locator('#ak-add').click(); await page.locator('#ak-fields tr').nth(2).locator('select').selectOption({ label: 'Türkçe net' });
    await page.locator('#ak-fields tr').nth(2).getByRole('button', { name: /yukarı taşı/ }).click();
    await expect(page.locator('#rs-layout')).toHaveValue('no:5\nnet1:7\nders2');
    let t = (await indir(page)).toString('latin1').split('\r\n');
    expect(t[0]).toBe(`101       20${KEY.slice(20)}`);
    expect(t[1]).toBe(`1042    16,5${KEY.slice(20)}`); // 17 doğru, 1 boş, 2 yanlış (çift işaret yanlış sayılır)
    // ayraçlı dosya + işaret ve harf ayarları
    await page.locator('#rs-layout').fill('no:10\nisim:15\nsoyisim:15\nders1\nnet:7');
    await page.locator('#ak-ayrac').selectOption(';'); await page.locator('#ak-bos').selectOption('-'); await page.locator('#ak-cift').selectOption('X');
    await page.locator('#ak-ondalik').selectOption('.'); await page.locator('#ak-ascii').check(); await page.locator('#ak-baslik').check();
    t = (await indir(page)).toString('latin1').split('\r\n');
    expect(t[0]).toBe('Ogrenci no;Ad (soyadsiz);Soyad;Turkce;Net');
    expect(t[2]).toBe(`1042;MERT CAN;YILDIZ;B-X${KEY.slice(3, 20)};36.5`);
    // kaydet, başka düzene geç, geri dön
    await page.locator('#ak-ad').fill('Takip programı'); await page.locator('#ak-save').click();
    await expect(page.locator('#ak-note')).toContainText('kaydedildi');
    await page.locator('#rs-preset').selectOption('basit'); await expect(page.locator('#rs-layout')).toHaveValue('no:10\nkitapcik:1\ncevaplar');
    await page.reload(); await page.locator('#tab-sonuc').click(); await page.locator('#rs-fixed').click();
    await page.locator('#rs-preset').selectOption({ label: 'Takip programı' });
    await expect(page.locator('#ak-ayrac')).toHaveValue(';'); await expect(page.locator('#ak-cift')).toHaveValue('X');
    const paylas = await indir(page, '#ak-out');
    expect(paylas.toString()).not.toContain('YILDIZ');
    const p2 = await (await browser.newContext()).newPage(); await p2.goto(page.url()); await p2.locator('#tab-sonuc').click(); await p2.locator('#rs-fixed').click();
    await p2.locator('#ak-in').setInputFiles(file('d.json', '{"a":1}')); await expect(p2.locator('#kp-error')).toContainText('aktarım düzeni dosyası değil');
    await p2.locator('#ak-in').setInputFiles({ name: 'd.json', mimeType: 'application/json', buffer: paylas });
    await expect(p2.locator('#rs-layout')).toHaveValue('no:10\nisim:15\nsoyisim:15\nders1\nnet:7');
    await p2.context().close();
    page.once('dialog', (d) => d.accept()); await page.locator('#ak-del').click();
    await expect(page.locator('#rs-preset option', { hasText: 'Takip programı' })).toHaveCount(0);
    expect(errors).toEqual([]); expect(external).toEqual([]);
  });

  test('düzen FMT tanımından ve örnek dosyadan çıkarılır; içe aktarma tanımı kaydedilir', async ({ page }) => {
    await sonuclar(page);
    await page.locator('#im-ad').fill('Okuyucu'); await page.locator('#im-save').click(); await expect(page.locator('#kp-status')).toContainText('"Okuyucu" tanımı kaydedildi');
    await page.locator('#im-def').fill(''); await page.locator('#im-kayit').selectOption(''); await page.locator('#im-kayit').selectOption('Okuyucu');
    await expect(page.locator('#im-def')).toHaveValue(/TÜRKÇE 7 20/);
    await page.locator('#tab-sonuc').click(); await page.locator('#rs-fixed').click();
    await page.locator('#ak-fmt').setInputFiles(file('p.fmt', 'TC KIMLIK NO,1,11\nOGRENCI NO,12,6\nADI,20,12\nSOYADI,32,12\nKITAPCIK TURU,44,1\nTURKCE,45,20\nMATEMATIK,65,20\n'));
    await expect(page.locator('#rs-layout')).toHaveValue('bosluk:11\nno:6\nbosluk:2\nisim:12\nsoyisim:12\nkitapcik:1\nders1:20\nders2:20');
    await expect(page.locator('#ak-note')).toContainText('TC KIMLIK NO');
    await page.locator('#ak-fmt').setInputFiles(file('ornek.txt', Array.from({ length: 5 }, (_, i) => `00010${i} A${KEY}`).join('\r\n')));
    await expect(page.locator('#rs-layout')).toHaveValue('no0:6\nbosluk:1\nkitapcik:1\ncevaplar:40');
  });
});

test.describe('Öğrenci listesini başka yazılımdan alma', () => {
  test('başlıksız ve uzun numaralı liste eşlenir, tam numara dosyaya yazılır, eşleme hatırlanır', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const liste = (a: string) => `Kayıt;Öğrencinin tam adı;Grubu\n202600101;${a};12-A\n202600102;Mert Yıldız;12-A\n`;
    await page.locator('#st-file').setInputFiles(file('l.csv', liste('Elif Kaya')));
    await expect(page.locator('#le-dialog')).toBeVisible();
    await expect(page.locator('#le-no')).toHaveValue('0'); await expect(page.locator('#le-ad')).toHaveValue('1');
    await expect(page.locator('#le-ok')).toBeDisabled();
    await page.locator('#le-uzun').selectOption('son6'); await expect(page.locator('#le-info')).toContainText('2 öğrenci alınacak');
    await page.locator('#le-ok').click();
    await expect(page.locator('#st-import-info')).toContainText('2 öğrenci eklendi'); await expect(page.locator('#st-rows')).toContainText('600101');
    // aynı düzendeki ikinci dosya sorulmadan alınır; adı değişen numara söylenir
    await page.locator('#st-file').setInputFiles(file('l2.csv', liste('Elif Kaya Er')));
    await expect(page.locator('#st-import-info')).toContainText('2 öğrenci güncellendi'); await expect(page.locator('#st-import-info')).toContainText('Elif Kaya → Elif Kaya Er');
    const ls = await page.evaluate(async () => { const L = await import('/optik-okuma/kurum/duzen.js' as any), D = await import('/optik-okuma/kurum/db.js' as any); const s = (await D.all('ogrenci'))[0]; return L.buildLines(L.parseDuzen('kurumno:12\nad:14').fields, [{ ...s, answers: '' }], null, {}).lines[0]; });
    expect(ls).toBe('202600101   ELİF KAYA ER  ');
  });

  test('yapıştırılan tablo alınır; vazgeçilince hiçbir şey değişmez; T.C. kimlik numarası alınmaz', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    await page.locator('#st-paste').click(); await page.locator('#yp-text').fill('Numara\tAdı\tSoyadı\tSınıf\tŞube\n7\tAli\tCan\t9\tB\n'); await page.locator('#yp-ok').click();
    await expect(page.locator('#st-rows')).toContainText('Ali Can'); await expect(page.locator('#st-rows')).toContainText('9-B');
    // 10000000146: sağlaması tutan, bilinen örnek değer
    await page.locator('#st-file').setInputFiles(file('t.csv', 'No;Ad Soyad\n10000000146;Deneme Kişi\n'));
    await expect(page.locator('#le-dialog')).toContainText('T.C. kimlik'); await expect(page.locator('#le-ok')).toBeDisabled();
    await page.locator('#le-dialog').getByRole('button', { name: 'Vazgeç' }).click();
    await expect(page.locator('#st-import-info')).toContainText('hiçbir öğrenci değiştirilmedi'); await expect(page.locator('#st-rows tr')).toHaveCount(1);
  });

  test('sayfa sayfa şube listesi (Excel): şube başlıktan alınır, yinelenen numara bildirilir', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const b64 = await page.evaluate(async () => {
      const B = await import('/assets/js/ba.js' as any); await B.loadScript('/vendor/xlsx@0.20.3/xlsx.full.min.js');
      const X = (window as any).XLSX, wb = X.utils.book_new(), add = (n: string, a: any[]) => X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(a), n);
      add('9A', [['Örnek Lisesi'], ['9. Sınıf / A Şubesi Sınıf Listesi'], ['S.No', 'Öğrenci No', 'Adı', 'Soyadı'], [1, 11, 'Ece', 'Ak'], [2, 12, 'Can', 'Er']]);
      add('9B', [['9. Sınıf / B Şubesi Sınıf Listesi'], ['S.No', 'Öğrenci No', 'Adı', 'Soyadı'], [1, 13, 'Su', 'Ay'], [2, 11, 'Naz', 'Su']]);
      add('Notlar', [['Bu sayfa boş bırakıldı']]);
      return X.write(wb, { type: 'base64', bookType: 'xlsx' });
    });
    await page.locator('#st-file').setInputFiles({ name: 'l.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from(b64, 'base64') });
    const info = page.locator('#st-import-info');
    await expect(info).toContainText('3 öğrenci eklendi'); await expect(info).toContainText('11 numarası "9A" sayfasında da var'); await expect(info).toContainText('Notlar');
    await expect(page.locator('#st-rows tr', { hasText: 'Ece Ak' })).toContainText('9-A'); await expect(page.locator('#st-rows tr', { hasText: 'Su Ay' })).toContainText('9-B');
  });

  test('360 px genişlikte sayfa taşmaz', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 }); await sonuclar(page);
    await page.locator('#tab-sonuc').click(); await page.locator('#rs-fixed').click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await page.locator('#tab-ogrenci').click(); await page.locator('#st-file').setInputFiles(file('x.csv', 'a;b\nAli Can;7\nVeli Er;9\n'));
    await expect(page.locator('#le-dialog')).toBeVisible();
    expect(await page.locator('#le-dialog').evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
  });
});
