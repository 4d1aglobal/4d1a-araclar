import { test, expect, Page } from '@playwright/test';
import { trackExternalRequests } from './helpers';

// Klasör seçici, tarayıcının gerçek dosya sistemi arayüzünü sunan özel deposundaki (OPFS) bir klasörü döndürür:
// yazma, geri okuma, silme ve klasör bağlantısının veritabanında saklanması gerçek kodla çalışır.
const klasor = (page: Page) => page.addInitScript(() => {
  (window as any).showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Yedekler', { create: true });
});
const dosyalar = (page: Page) => page.evaluate(async () => {
  const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('Yedekler', { create: true }), out: any[] = [];
  for await (const [ad, h] of (d as any).entries()) out.push({ ad, metin: await h.getFile().then((f: File) => f.text()).catch(() => '') }); // o an yazılan dosya: boş say
  return out.sort((a, b) => a.ad.localeCompare(b.ad));
});
async function parola(page: Page, pw: string) {
  const d = page.locator('dialog.kp-dialog[open]'); await expect(d).toBeVisible();
  for (const i of await d.locator('input').all()) await i.fill(pw);
  await d.locator('button[type=submit]').click(); await expect(d).toHaveCount(0);
}
const ogrenci = (page: Page, csv: string) => page.locator('#st-file').setInputFiles({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('No;Ad Soyad;Sınıf\n' + csv) });
const gizle = (page: Page) => page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete (document as any).visibilityState; });

test.describe('Optik Okuma otomatik yedek', () => {
  test('saklama kuralı: son 10, saatlik, günlük; başka bilgisayarın dosyası silinmez', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const Y = await import('/optik-okuma/kurum/otoyedek.js' as any);
      const simdi = new Date(2026, 11, 26, 14, 30, 0).getTime(), dk = 60e3, gun = 864e5, ad = (t: number, o = {}) => Y.dosyaAdi('aaaa', t, o);
      const son = Array.from({ length: 12 }, (_, i) => ad(simdi - i * dk)); // 14:30 … 14:19
      const dun = [ad(simdi - gun), ad(simdi - gun - 5 * dk)], eski = [ad(simdi - 40 * gun)], once = [ad(simdi - 5 * gun, { once: true, sifreli: true }), ad(simdi - 5 * gun + dk)];
      const baska = [Y.dosyaAdi('bbbb', simdi - 90 * gun), 'odev.json', 'optik-otomatik-yedek-notlar.json'];
      const sil = Y.silinecekler([...son, ...dun, ...eski, ...once, ...baska], 'aaaa', simdi);
      return { sil: sil.sort(), bekle: [son[10], son[11], dun[1], eski[0]].sort(), coz: Y.adCoz(once[0]), hepsi: Y.silinecekler(eski, 'aaaa', simdi) };
    });
    expect(r.sil).toEqual(r.bekle);
    expect(r.coz).toMatchObject({ kod: 'aaaa', once: true, sifreli: true });
    expect(r.hepsi).toEqual([]); // elde tek yedek varsa ne kadar eski olursa olsun kalır
  });

  test('şifreli yedek kendiliğinden yazılır; tarayıcı verisi silinince klasörden geri gelir', async ({ page }) => {
    const external = trackExternalRequests(page), errors: string[] = []; page.on('pageerror', (e) => errors.push(String(e)));
    await klasor(page);
    await page.goto('/optik-okuma/kurum/#kurum'); await page.locator('#tab-kurum').click();
    await expect(page.locator('#oy-durum')).toHaveText('Otomatik yedek kapalı.');
    await page.locator('#oy-ac').click(); await parola(page, 'gizli-parola-1');
    await expect(page.locator('#oy-durum')).toContainText('Otomatik yedek açık. Klasör: Yedekler.');
    expect(await dosyalar(page)).toEqual([]); // boş panel yedeklenmez
    await page.locator('#tab-ogrenci').click(); await ogrenci(page, '101;Elif Kaya;11-A\n102;Mert Yıldız;12-A\n');
    await expect(page.locator('#st-rows tr')).toHaveCount(2);
    await gizle(page); // sekme arka plana geçince beklemeden yazılır
    await expect.poll(async () => (await dosyalar(page)).filter((d) => d.metin).length).toBe(1);
    const [d] = await dosyalar(page);
    expect(d.ad).toMatch(/^optik-otomatik-yedek-[a-z0-9]{4}-\d{8}-\d{6}-sifreli\.json$/);
    expect(d.metin).not.toContain('Elif'); expect(JSON.parse(d.metin).tur).toBe('4d1a-optik-kurum-yedek-sifreli');

    // sayfa yedek yazılmadan kapanırsa sonraki açılışta tamamlanır; klasör ve anahtar hatırlanır
    await ogrenci(page, '103;Ali Can;12-A\n'); await expect(page.locator('#st-rows tr')).toHaveCount(3);
    await page.reload();
    await expect.poll(async () => (await dosyalar(page)).filter((x) => x.metin).length, { timeout: 15_000 }).toBeGreaterThan(1);

    // tarayıcı verisi silinmiş gibi: iki veritabanı ve işaret gider, klasör kalır
    await page.goto('/optik-okuma/karne/');
    await page.evaluate(async () => { localStorage.clear(); for (const n of ['optik-kurum', 'optik-yedek']) await new Promise((r) => { const q = indexedDB.deleteDatabase(n); q.onsuccess = r; }); });
    await page.goto('/optik-okuma/kurum/'); await expect(page.locator('#st-rows tr')).toHaveCount(0);
    await page.locator('#tab-kurum').click(); await page.locator('#oy-geri').click();
    await expect(page.locator('#oy-satirlar tr').first()).toContainText('(en yeni)');
    page.on('dialog', (x) => x.accept());
    await page.locator('#oy-satirlar button').first().click();
    await parola(page, 'gizli-parola-1');
    await expect(page.locator('#kp-status')).toContainText('Yedek geri yüklendi');
    await page.locator('#tab-ogrenci').click(); await expect(page.locator('#st-rows tr')).toHaveCount(3);
    expect(external).toEqual([]); expect(errors).toEqual([]);
  });

  test('açıkken geri yükleme tek onayla: parola sorulmaz, önceki veri klasöre yazılır', async ({ page }) => {
    await klasor(page); await page.goto('/optik-okuma/kurum/');
    await ogrenci(page, '101;Elif Kaya;11-A\n'); await expect(page.locator('#st-rows tr')).toHaveCount(1);
    await page.locator('#tab-kurum').click(); await page.locator('#oy-ac').click(); await parola(page, 'gizli-parola-1');
    await expect(page.locator('#kp-status')).toContainText('geri okunarak denetlendi');
    await page.locator('#tab-ogrenci').click(); await ogrenci(page, '102;Mert Yıldız;12-A\n'); await expect(page.locator('#st-rows tr')).toHaveCount(2);
    await page.locator('#tab-kurum').click(); await page.locator('#oy-geri').click();
    const onaylar: string[] = []; page.on('dialog', (x) => { onaylar.push(x.message()); x.accept(); });
    await page.locator('#oy-satirlar button').last().click();
    await expect(page.locator('#kp-status')).toContainText('Önceki veri de yedek klasörüne yazıldı');
    expect(onaylar.length).toBe(1);
    expect((await dosyalar(page)).filter((d) => d.ad.includes('-geri-yukleme-oncesi-sifreli')).length).toBe(1);
    await page.locator('#tab-ogrenci').click(); await expect(page.locator('#st-rows tr')).toHaveCount(1);
  });

  test('klasöre yazılamazsa uyarı çıkar, düzelince kalkar; bütün veriyi silmek dosyalara dokunmaz', async ({ page }) => {
    await klasor(page); await page.goto('/optik-okuma/kurum/');
    await ogrenci(page, '101;Elif Kaya;11-A\n'); await expect(page.locator('#st-rows tr')).toHaveCount(1);
    await page.locator('#tab-kurum').click(); await page.locator('#oy-ac').click(); await parola(page, '');
    await expect(page.locator('#oy-durum')).toContainText('Dosyalar şifresiz');
    const once = (await dosyalar(page)).length; expect(once).toBe(1);
    await page.evaluate(() => { const P = (window as any).FileSystemDirectoryHandle.prototype; (window as any).__g = P.getFileHandle; P.getFileHandle = async () => { throw new DOMException('yok', 'NotFoundError'); }; });
    await page.locator('#oy-simdi').click();
    await expect(page.locator('#oy-uyari')).toContainText('Yedek klasörüne ulaşılamıyor');
    await page.evaluate(() => { (window as any).FileSystemDirectoryHandle.prototype.getFileHandle = (window as any).__g; });
    await page.locator('#oy-uyari-is').click();
    await expect(page.locator('#oy-uyari')).toBeHidden();
    const n = (await dosyalar(page)).length;
    await page.locator('#ku-wipe').click(); await page.locator('#ku-wipe-yes').click();
    await expect(page.locator('#oy-durum')).toHaveText('Otomatik yedek kapalı.');
    expect((await dosyalar(page)).length).toBe(n);
  });

  test('tarayıcı izni geri alınmışsa uyarı izin ister; bozuk yedek veriyi değiştirmez', async ({ page }) => {
    await klasor(page); await page.goto('/optik-okuma/kurum/');
    await ogrenci(page, '101;Elif Kaya;11-A\n'); await expect(page.locator('#st-rows tr')).toHaveCount(1);
    await page.locator('#tab-kurum').click(); await page.locator('#oy-ac').click(); await parola(page, '');
    await expect(page.locator('#oy-durum')).toContainText('Son yedek');
    await page.evaluate(async () => {
      const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('Yedekler'), h = await d.getFileHandle('optik-otomatik-yedek-zzzz-20300101-120000.json', { create: true });
      const w = await (h as any).createWritable(); await w.write('{bozuk'); await w.close();
      const P = (window as any).FileSystemHandle.prototype; let izin = 'prompt';
      P.queryPermission = async () => izin; P.requestPermission = async () => (izin = 'granted');
    });
    await page.locator('#tab-kurum').click();
    await expect(page.locator('#oy-uyari')).toContainText('yeniden izin istiyor');
    await page.locator('#oy-uyari-is').click(); await expect(page.locator('#oy-uyari')).toBeHidden();
    await page.locator('#oy-geri').click(); await page.locator('#oy-satirlar button').first().click();
    await expect(page.locator('#kp-error')).toContainText('Yedek dosyası okunamadı');
    await page.locator('#tab-ogrenci').click(); await expect(page.locator('#st-rows tr')).toHaveCount(1);
  });

  test('yedeksiz sonuç varsa hatırlatır; ertelenebilir; klasör desteği yoksa elle yol gösterilir', async ({ page }) => {
    await page.addInitScript(() => { delete (window as any).showDirectoryPicker; });
    await page.goto('/optik-okuma/kurum/'); await expect(page.locator('#oy-uyari')).toBeHidden();
    await page.evaluate(async () => { const DB = await import('/optik-okuma/kurum/db.js' as any); await DB.put('sonuc', { sinavId: 1, no: '101', answers: 'A' }); });
    await page.reload(); await expect(page.locator('#oy-uyari')).toContainText('henüz yedeği yok');
    await page.locator('#oy-uyari-is').click(); await expect(page.locator('#ku-backup')).toBeFocused();
    await expect(page.locator('#oy-dugmeler')).toBeHidden(); await expect(page.locator('#oy-durum')).toContainText('Chrome ya da Edge');
    await page.locator('#oy-uyari-sonra').click(); await page.reload();
    await page.locator('#tab-kurum').click(); await expect(page.locator('#oy-uyari')).toBeHidden();
  });
});
