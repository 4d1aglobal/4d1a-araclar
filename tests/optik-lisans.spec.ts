import { test, expect } from '@playwright/test';
import { createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import { resolve } from 'node:path';
import { trackExternalRequests } from './helpers';
import type { Page, BrowserContext } from '@playwright/test';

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
    await page.locator('#ku-lic-del').click(); await page.locator('#ku-lic-del').click(); // iki adımlı onay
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

  // üretim anahtarı yerine test anahtarı: sınır ancak anahtar tanımlıyken uygulanır
  async function withKey(ctx: Page | BrowserContext) {
    await ctx.route('**/optik-okuma/kurum/lisans.js', async (route) => {
      const res = await route.fetch(); const body = (await res.text()).replace('export const PUBLIC_KEYS = [];', `export const PUBLIC_KEYS = ['${PUB}'];`);
      await route.fulfill({ response: res, body });
    });
  }
  const used = (page: Page, n: number) => page.addInitScript((v) => { if (!localStorage.getItem('optik-deneme')) localStorage.setItem('optik-deneme', String(v)); }, n);
  const KEY = 'ABCDEEDCBAABCDEEDCBAABCDEEDCBAABCDEEDCBA';
  async function sheet(page: Page, no: string, seed: number) {
    const b64 = await page.evaluate(async (o) => {
      const F = await import('/optik-okuma/form.js');
      const key = o.key.split('').map((c: string, i: number) => ((i + o.seed) % 7 ? c : 'ABCDE'[(i + o.seed) % 5])).join('');
      return F.sample(40, 5, key, o.seed, { name: 'Öğrenci', no: o.no }).canvas.toDataURL('image/png').split(',')[1];
    }, { no, seed, key: KEY });
    return { name: `${no}.png`, mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') };
  }
  const LIC = (o: any = {}) => ({ name: 'k.lisans', mimeType: 'text/plain', buffer: Buffer.from(lic({ no: 'L-5', kurum: 'Büyük Kurs', ogrenci: 250, baslangic: iso(earlier), bitis: iso(later), ...o })) });
  async function exam(page: Page) {
    await page.locator('#tab-sinav').click(); await page.locator('#ex-new').click();
    await page.locator('#ex-ad').fill('Deneme'); await page.locator('#ex-n').fill('40'); await page.locator('#ex-keyA').fill(KEY);
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('kaydedildi');
    await page.locator('#tab-okuma').click();
  }

  test('anahtar tanımlı değilken (beta) sınır ve deneme kutusu yok', async ({ page }) => {
    await used(page, 500);
    await page.goto('/optik-okuma/');
    await page.locator('#drop input[type=file]').setInputFiles(await sheet(page, '1001', 3));
    await expect(page.locator('#t-count')).toHaveText('1');
    await expect(page.locator('#trial')).toBeHidden();
  });

  test('tek sınav sayfası: örnekler sayılmaz, hak bitince okuma durur, sonuçlar kalır; hak panelle ortaktır', async ({ page, context }) => {
    await withKey(context); await used(page, 98);
    await page.goto('/optik-okuma/');
    await expect(page.locator('#trial')).toContainText('100 kâğıttan 2 kâğıt hakkınız kaldı');
    await page.locator('#demo').click();
    await expect(page.locator('#status')).toContainText('Üç örnek kâğıt okundu');
    await expect(page.locator('#trial')).toContainText('2 kâğıt hakkınız kaldı');
    const files = [await sheet(page, '1001', 3), await sheet(page, '1002', 4), await sheet(page, '1003', 5)];
    await page.locator('#drop input[type=file]').setInputFiles(files);
    await expect(page.locator('#error')).toContainText('100 kâğıtlık ücretsiz deneme bitti');
    await expect(page.locator('#t-count')).toHaveText('2');
    await expect(page.locator('#csv')).toBeVisible();
    const dl = page.waitForEvent('download'); await page.locator('#csv').click(); await dl;
    await expect(page.locator('#trial a[href*="wa.me"]')).toBeVisible();
    // bağlantı panelin lisans bölümünü açar; hak orada da bitmiştir
    await page.locator('#trial a', { hasText: 'Lisans dosyam var' }).click();
    await expect(page.locator('#ku-lic')).toBeVisible();
    await expect(page.locator('#ku-lic')).toContainText('100 kâğıtlık ücretsiz deneme bitti');
    await expect(page.locator('#kp-trial')).toBeVisible();
    // panelde yüklenen lisans tek sınav sayfasını da açar
    await page.locator('#ku-lic-file').setInputFiles(LIC());
    await expect(page.locator('#ku-lic')).toContainText('Lisanslı: Büyük Kurs');
    await expect(page.locator('#kp-trial')).toBeHidden();
    await page.goto('/optik-okuma/');
    await page.locator('#drop input[type=file]').setInputFiles(files);
    await expect(page.locator('#t-count')).toHaveText('3');
    await expect(page.locator('#trial')).toBeHidden();
  });

  test('panel: aynı kâğıt iki kez sayılmaz, hak bitince okuma ve dosya aktarma durur, veri kilitlenmez', async ({ page }) => {
    await withKey(page); await used(page, 98);
    await page.goto('/optik-okuma/kurum/');
    await exam(page);
    const a = await sheet(page, '1001', 3), b = await sheet(page, '1002', 4), c = await sheet(page, '1003', 5);
    const input = page.locator('#rd-drop input[type=file]'), used2 = () => page.evaluate(() => localStorage.getItem('optik-deneme'));
    await input.setInputFiles(a); await expect(page.locator('#rd-rows tr')).toHaveCount(1); await expect.poll(used2).toBe('99');
    await input.setInputFiles(a); await expect(page.locator('#rd-rows tr')).toHaveCount(2); expect(await used2()).toBe('99');
    await input.setInputFiles([b, c]);
    await expect(page.locator('#kp-error')).toContainText('ücretsiz deneme bitti');
    await expect(page.locator('#rd-rows tr')).toHaveCount(3); expect(await used2()).toBe('100');
    // cihaz dosyası da aynı haktan düşer
    await page.locator('#tab-aktar').click();
    await page.locator('#im-fmt').setInputFiles({ name: 'f.fmt', mimeType: 'text/plain', buffer: Buffer.from('NO,1,6\nAD,7,20\nKITAPCIK,27,1\nCEVAP,28,40\n') });
    await page.locator('#im-file').setInputFiles({ name: 'o.dat', mimeType: 'text/plain', buffer: Buffer.from('2001  ' + 'YENI OGRENCI'.padEnd(20) + 'A' + KEY) });
    await page.locator('#im-run').click();
    await expect(page.locator('#kp-error')).toContainText('ücretsiz deneme bitti');
    // var olan sonuçlar görünür, yedek alınır
    await page.locator('#tab-sonuc').click();
    await expect(page.locator('#rs-rows tr')).toHaveCount(2);
    // bütün verileri silmek deneme hakkını geri getirmez
    await page.locator('#tab-kurum').click();
    await page.locator('#ku-wipe').click(); await page.locator('#ku-wipe-yes').click();
    await expect(page.locator('#kp-status')).toContainText('Bütün veriler silindi');
    await expect(page.locator('#ku-lic')).toContainText('ücretsiz deneme bitti');
  });

  test('süresi dolan lisans okumayı durdurur; geçersiz dosya geçerli lisansın yerine yazılmaz', async ({ page }) => {
    await withKey(page); await used(page, 100);
    await page.goto('/optik-okuma/kurum/');
    await page.locator('#tab-kurum').click();
    await page.locator('#ku-lic-file').setInputFiles(LIC());
    await expect(page.locator('#ku-lic')).toContainText('Lisanslı');
    await page.locator('#ku-lic-file').setInputFiles(LIC({ baslangic: '2020-01-01', bitis: '2021-01-01' }));
    await expect(page.locator('#kp-error')).toContainText('süresi 01.01.2021 tarihinde doldu');
    await expect(page.locator('#ku-lic')).toContainText('Lisanslı');
    await page.evaluate((t) => localStorage.setItem('optik-lisans', t), lic({ no: 'L-8', kurum: 'Eski', ogrenci: 50, baslangic: '2020-01-01', bitis: '2021-01-01' }));
    await page.reload();
    await expect(page.locator('#kp-trial')).toContainText('süresi 01.01.2021 tarihinde doldu');
    await expect(page.locator('#kp-trial')).toContainText('deneme bitti');
  });

  test('denemede öğrenci sınırı yok; lisansta paket sınırı uygulanır, mezunlar sayılmaz', async ({ page }) => {
    await withKey(page);
    await page.goto('/optik-okuma/kurum/');
    const csv = (from: number, n: number, sinif = '9-A') => ({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('No;Ad Soyad;Sınıf\n' + Array.from({ length: n }, (_, i) => `${from + i};Öğrenci ${from + i};${sinif}`).join('\n') + '\n') });
    const info = page.locator('#st-import-info');
    await page.locator('#st-file').setInputFiles(csv(1000, 60)); await expect(info).toContainText('60 öğrenci eklendi');
    await page.locator('#st-file').setInputFiles(csv(3000, 5, 'Mezun 2026')); await expect(info).toContainText('5 öğrenci eklendi');
    await page.locator('#tab-kurum').click();
    await page.locator('#ku-lic-file').setInputFiles(LIC({ ogrenci: 62 })); await expect(page.locator('#ku-lic')).toContainText('62 öğrenciye kadar');
    await page.locator('#tab-ogrenci').click();
    await page.locator('#st-file').setInputFiles(csv(1000, 65)); await expect(info).toContainText('2 öğrenci eklendi, 60 öğrenci güncellendi');
    await expect(info).toContainText('3 öğrenci eklenmedi: lisansınız 62 öğrenciye kadar');
    await page.locator('#st-no').fill('2000'); await page.locator('#st-ad').fill('Fazla Öğrenci'); await page.locator('#st-save').click();
    await expect(page.locator('#kp-error')).toContainText('Yeni öğrenci eklenemedi');
  });

  test('lisans sunucusu: ilk açılışta etkinleşir, bilgisayar sınırı uygulanır, bırakılınca başka bilgisayar kullanır, çevrimdışı çalışır', async ({ browser }) => {
    const mod: any = await import('../lisans-sunucu/src/index.js');
    const worker = mod.default && mod.default.fetch ? mod.default : mod.default.default;
    const tk = generateKeyPairSync('ed25519');
    const TOKEN_PUB = tk.publicKey.export({ format: 'jwk' }).x as string;
    const kv = new Map<string, string>();
    const sent: any[] = [];
    let offline = false;
    const env = {
      CIHAZLAR: { get: async (k: string, t?: string) => (kv.has(k) ? (t === 'json' ? JSON.parse(kv.get(k)!) : kv.get(k)) : null), put: async (k: string, v: string) => { kv.set(k, v); } },
      LISANS_ACIK_ANAHTARLAR: PUB, JETON_OZEL_ANAHTAR: (tk.privateKey.export({ format: 'der', type: 'pkcs8' }) as Buffer).toString('base64url'),
      IPTAL: 'L-IPTAL', IZINLI_KAYNAKLAR: 'http://127.0.0.1:3100,http://localhost:3100',
    };
    async function setup(ctx: BrowserContext) {
      await ctx.route('**/optik-okuma/kurum/lisans.js', async (route) => {
        const res = await route.fetch();
        const body = (await res.text()).replace('export const PUBLIC_KEYS = [];', `export const PUBLIC_KEYS = ['${PUB}'];`).replace('export const TOKEN_KEYS = [];', `export const TOKEN_KEYS = ['${TOKEN_PUB}'];`);
        await route.fulfill({ response: res, body });
      });
      await ctx.route('https://lisans.4d1a.com/**', async (route) => {
        if (offline) return route.abort('internetdisconnected');
        const q = route.request();
        if (q.method() === 'POST') sent.push(JSON.parse(q.postData() || '{}'));
        const r: Response = await worker.fetch(new Request(q.url(), { method: q.method(), headers: q.headers(), body: q.method() === 'POST' ? q.postData() : undefined }), env);
        const headers: Record<string, string> = {}; r.headers.forEach((v, k) => { headers[k] = v; });
        await route.fulfill({ status: r.status, headers, body: await r.text() });
      });
      const page = await ctx.newPage();
      await page.goto('/optik-okuma/kurum/'); await page.locator('#tab-kurum').click();
      return page;
    }
    const upload = (page: Page, text: string) => page.locator('#ku-lic-file').setInputFiles({ name: 'k.lisans', mimeType: 'text/plain', buffer: Buffer.from(text) });
    const L = lic({ no: 'L-7', kurum: 'Tek PC Kursu', ogrenci: 100, cihaz: 1, baslangic: iso(earlier), bitis: iso(later) });

    const ctxA = await browser.newContext(), a = await setup(ctxA);
    await upload(a, L);
    await expect(a.locator('#ku-lic')).toContainText('Lisanslı: Tek PC Kursu');
    await expect(a.locator('#ku-lic')).toContainText('Bu bilgisayarda etkin');
    // sunucuya yalnızca lisans ve rastgele cihaz kimliği gider
    expect(Object.keys(sent[0]).sort()).toEqual(['cihaz', 'lisans']);
    expect(sent[0].cihaz).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(JSON.parse(kv.get('l:L-7')!).cihazlar).toHaveLength(1);

    // ikinci bilgisayar: sınır dolu
    const ctxB = await browser.newContext(), b = await setup(ctxB);
    await upload(b, L);
    await expect(b.locator('#ku-lic')).toContainText('Bu lisans 1 bilgisayarda etkin');
    await expect(b.locator('#ku-lic')).not.toContainText('Lisanslı');

    // çevrimdışı: A belgesiyle çalışmaya devam eder
    offline = true;
    await a.reload(); await a.locator('#tab-kurum').click();
    await expect(a.locator('#ku-lic')).toContainText('Lisanslı: Tek PC Kursu');
    offline = false;

    // A bırakır, B etkinleşir
    await a.locator('#ku-lic-del').click(); await a.locator('#ku-lic-del').click();
    await expect(a.locator('#ku-lic')).toContainText('Lisans yüklenmedi');
    expect(JSON.parse(kv.get('l:L-7')!).cihazlar).toHaveLength(0);
    await upload(b, L);
    await expect(b.locator('#ku-lic')).toContainText('Bu bilgisayarda etkin');

    // belge süresi dolunca (45 gün) ve sunucu yoksa lisans uygulanmaz; iptal edilen lisans etkinleşmez
    const r = await b.evaluate(async ({ L }) => {
      const M = await import('/optik-okuma/kurum/lisans.js');
      const v = await M.verifyLicense(L);
      const soon = await M.verifyToken(M.storedToken(), v.data, M.TOKEN_KEYS, new Date(Date.now() + 31 * 864e5));
      const late = await M.verifyToken(M.storedToken(), v.data, M.TOKEN_KEYS, new Date(Date.now() + 46 * 864e5));
      return { soon, late };
    }, { L });
    expect(r.soon).toMatchObject({ ok: true, renew: true });
    expect(r.late.ok).toBe(false);
    await upload(b, lic({ no: 'L-IPTAL', kurum: 'İptal', ogrenci: 10, baslangic: iso(earlier), bitis: iso(later) }));
    await expect(b.locator('#ku-lic')).toContainText('iptal edilmiş');
    await ctxA.close(); await ctxB.close();
  });

  test('lisans sunucusu: imza anahtarını kurulumda bir kez üretir, özel kısmı göstermez; kurulmadan belge vermez', async () => {
    const mod: any = await import('../lisans-sunucu/src/index.js');
    const worker = mod.default && mod.default.fetch ? mod.default : mod.default.default;
    const kv = new Map<string, string>();
    const env = {
      CIHAZLAR: { get: async (k: string, t?: string) => (kv.has(k) ? (t === 'json' ? JSON.parse(kv.get(k)!) : kv.get(k)) : null), put: async (k: string, v: string) => { kv.set(k, v); } },
      LISANS_ACIK_ANAHTARLAR: PUB, IZINLI_KAYNAKLAR: 'https://araclar.4d1a.com,app://optik',
    };
    const activate = () => worker.fetch(new Request('https://x.test/etkinlestir', { method: 'POST', headers: { Origin: 'app://optik' }, body: JSON.stringify({ lisans: lic({ no: 'L-9', kurum: 'K', ogrenci: 10, baslangic: iso(earlier), bitis: iso(later) }), cihaz: 'A'.repeat(24) }) }), env);
    expect((await activate()).status).toBe(503);
    expect(kv.size).toBe(0);
    const durum = async () => (await worker.fetch(new Request('https://x.test/durum'), env)).json();
    const first = await durum(), second = await durum();
    expect(first.belgeAnahtari).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(second).toEqual(first);
    expect(Object.keys(first).sort()).toEqual(['belgeAnahtari', 'surum']);
    const r = await activate();
    expect(r.status).toBe(200);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('app://optik');
    const [body, sig] = (await r.json()).belge.split('.');
    const key = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: first.belgeAnahtari }, format: 'jwk' });
    expect(verify(null, Buffer.from(body, 'base64url'), key, Buffer.from(sig, 'base64url'))).toBe(true);
  });
});
