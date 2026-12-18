import { test, expect } from '@playwright/test';
import { generateKeyPairSync, sign } from 'node:crypto';
import { resolve } from 'node:path';
import { trackExternalRequests } from './helpers';

const HEAD = '-----BEGIN 4D1A OPTIK LISANS-----', TAIL = '-----END 4D1A OPTIK LISANS-----';
const b64u = (b: Buffer) => b.toString('base64url');
const iso = (d: Date) => d.toISOString().slice(0, 10);
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const PUB = publicKey.export({ format: 'jwk' }).x as string;
function lic(data: any) {
  const json = Buffer.from(JSON.stringify({ t: '4d1a-optik-lisans', v: 1, ...data }));
  return `${HEAD}\n${b64u(json)}.${b64u(sign(null, json, privateKey))}\n${TAIL}\n`;
}
const later = new Date(Date.now() + 200 * 864e5), earlier = new Date(Date.now() - 200 * 864e5);

test.describe('Optik okuma kurum lisansı', () => {
  test('imza bilgisayarda doğrulanır: geçerli, değiştirilmiş, süresi dolmuş, anahtarsız', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const ok = lic({ no: 'L-1', kurum: 'Deneme Dershanesi', ogrenci: 250, paket: 'Kurum 250', baslangic: iso(earlier), bitis: iso(later) });
    const old = lic({ no: 'L-2', kurum: 'Eski Kurs', ogrenci: 100, baslangic: '2020-01-01', bitis: '2021-01-01' });
    const r = await page.evaluate(async ({ ok, old, pub }) => {
      const L = await import('/optik-okuma/kurum/lisans.js');
      const tampered = ok.replace(/^([A-Za-z0-9_-]+)\./m, (m: string, p: string) => {
        const d = JSON.parse(new TextDecoder().decode(L.unb64u(p))); d.ogrenci = 5000;
        return L.b64u(new TextEncoder().encode(JSON.stringify(d))) + '.';
      });
      return {
        ok: await L.verifyLicense(ok, [pub]), old: await L.verifyLicense(old, [pub]),
        tampered: await L.verifyLicense(tampered, [pub]), nokey: await L.verifyLicense(ok, []),
        junk: await L.verifyLicense('merhaba', [pub]), prod: L.PUBLIC_KEYS.length,
      };
    }, { ok, old, pub: PUB });
    expect(r.ok).toMatchObject({ ok: true, durum: 'gecerli', data: { kurum: 'Deneme Dershanesi', ogrenci: 250 } });
    expect(r.old.durum).toBe('suresi-doldu');
    expect(r.tampered.durum).toBe('imza-gecersiz');
    expect(r.nokey.durum).toBe('anahtar-yok');
    expect(r.junk.durum).toBe('bozuk');
  });

  test('panelde lisans yüklenir, kalıcı olur, kaldırılır; sahte lisans reddedilir; ağ isteği yok', async ({ page }) => {
    // üretim anahtarı yerine test anahtarı
    await page.route('**/optik-okuma/kurum/lisans.js', async (route) => {
      const res = await route.fetch(); const body = (await res.text()).replace('export const PUBLIC_KEYS = [];', `export const PUBLIC_KEYS = ['${PUB}'];`);
      await route.fulfill({ response: res, body });
    });
    const external = trackExternalRequests(page);
    await page.goto('/optik-okuma/kurum/');
    await page.locator('#tab-kurum').click();
    await expect(page.locator('#ku-lic')).toContainText('Lisans yüklenmedi');
    const bad = lic({ no: 'L-9', kurum: 'Sahte', ogrenci: 10, baslangic: iso(earlier), bitis: iso(later) }).replace(/\.([A-Za-z0-9_-]{10})/, '.AAAAAAAAAA');
    await page.locator('#ku-lic-file').setInputFiles({ name: 'sahte.lisans', mimeType: 'text/plain', buffer: Buffer.from(bad) });
    await expect(page.locator('#kp-error')).toContainText('imzası doğrulanamadı');
    const good = lic({ no: 'L-3', kurum: 'Deneme Dershanesi', ogrenci: 250, paket: 'Kurum 250', baslangic: iso(earlier), bitis: iso(new Date(Date.now() + 20 * 864e5)) });
    await page.locator('#ku-lic-file').setInputFiles({ name: 'deneme.lisans', mimeType: 'text/plain', buffer: Buffer.from(good) });
    await expect(page.locator('#ku-lic')).toContainText('Lisanslı: Deneme Dershanesi · 250 öğrenciye kadar');
    await expect(page.locator('#ku-lic')).toContainText('gün kaldı');
    await page.reload(); await page.locator('#tab-kurum').click();
    await expect(page.locator('#ku-lic')).toContainText('Lisanslı: Deneme Dershanesi');
    await page.locator('#ku-lic-del').click();
    await expect(page.locator('#ku-lic')).toContainText('Lisans yüklenmedi');
    expect(external).toEqual([]);
  });

  test('çevrimdışı imzalama aracı: anahtar üretir, lisans imzalar, panel doğrular', async ({ page, browser }) => {
    const tool = await browser.newPage();
    // "Farklı kaydet" penceresi yerine yazılanları yakalayan sahte seçici
    await tool.addInitScript(() => {
      (window as any).__saved = [];
      (window as any).showSaveFilePicker = async ({ suggestedName }: any) => ({
        createWritable: async () => ({ write: async (b: Blob) => (window as any).__saved.push({ name: suggestedName, text: await b.text() }), close: async () => {} }),
      });
    });
    await tool.goto('file://' + resolve('scripts/lisans/imzala.html'));
    await tool.locator('#gen').click();
    await expect(tool.locator('#key-state')).toContainText('Yeni anahtar üretildi');
    await tool.locator('#no').fill('L-2027-0001');
    await tool.locator('#kurum').fill('Örnek Kurs Merkezi');
    await tool.locator('#ogrenci').fill('500');
    await tool.locator('#form button[type=submit]').click();
    await expect(tool.locator('#sign-state')).toContainText('kaydedildi');
    const saved = await tool.evaluate(() => (window as any).__saved);
    expect(saved[0].name).toMatch(/^4d1a-optik-lisans-ozel-anahtar-.*\.json$/);
    expect(saved[1].name).toMatch(/^L-2027-0001-.*\.lisans$/);
    const keyFile = JSON.parse(saved[0].text), text = saved[1].text;
    expect(keyFile.t).toBe('4d1a-optik-lisans-ozel-anahtar');
    const pub = await tool.locator('#pub').inputValue();
    expect(pub).toBe(keyFile.acik);
    await page.goto('/optik-okuma/kurum/');
    const v = await page.evaluate(async ({ text, pub }) => (await import('/optik-okuma/kurum/lisans.js')).verifyLicense(text, [pub]), { text, pub });
    expect(v).toMatchObject({ ok: true, data: { kurum: 'Örnek Kurs Merkezi', ogrenci: 500, paket: 'Kurum 500' } });
  });

  test('ücretsiz sürüm 50 öğrenciye kadar; lisansla sınır kalkar, var olan veri kilitlenmez', async ({ page }) => {
    await page.route('**/optik-okuma/kurum/lisans.js', async (route) => {
      const res = await route.fetch(); const body = (await res.text()).replace('export const PUBLIC_KEYS = [];', `export const PUBLIC_KEYS = ['${PUB}'];`);
      await route.fulfill({ response: res, body });
    });
    await page.goto('/optik-okuma/kurum/');
    const csv = (from: number, n: number) => 'No;Ad Soyad;Sınıf\n' + Array.from({ length: n }, (_, i) => `${from + i};Öğrenci ${from + i};9-A`).join('\n') + '\n';
    await page.locator('#st-file').setInputFiles({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from(csv(1000, 52)) });
    await expect(page.locator('#st-import-info')).toContainText('50 öğrenci eklendi');
    await expect(page.locator('#st-import-info')).toContainText('2 öğrenci eklenmedi: ücretsiz sürüm 50 öğrenciye kadardır');
    await expect(page.locator('#st-rows tr')).toHaveCount(50);
    // güncelleme sınıra takılmaz
    await page.locator('#st-file').setInputFiles({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from(csv(1000, 3)) });
    await expect(page.locator('#st-import-info')).toContainText('0 öğrenci eklendi, 3 öğrenci güncellendi');
    // elle ekleme de durur
    await page.locator('#st-no').fill('2000'); await page.locator('#st-ad').fill('Fazla Öğrenci');
    await page.locator('#st-save').click();
    await expect(page.locator('#kp-error')).toContainText('Yeni öğrenci eklenemedi');
    // 250 öğrencilik lisans
    await page.locator('#tab-kurum').click();
    await expect(page.locator('#ku-lic')).toContainText('Ücretsiz sürüm 50 öğrenciye kadar bütün özellikleri içerir.');
    await page.locator('#ku-lic-file').setInputFiles({ name: 'k.lisans', mimeType: 'text/plain', buffer: Buffer.from(lic({ no: 'L-5', kurum: 'Büyük Kurs', ogrenci: 250, baslangic: iso(earlier), bitis: iso(later) })) });
    await expect(page.locator('#ku-lic')).toContainText('Lisanslı: Büyük Kurs');
    await page.locator('#tab-ogrenci').click();
    await page.locator('#st-file').setInputFiles({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from(csv(1000, 52)) });
    await expect(page.locator('#st-import-info')).toContainText('2 öğrenci eklendi, 50 öğrenci güncellendi');
    await expect(page.locator('#st-rows tr')).toHaveCount(52);
  });
});
