import { test, expect } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { trackExternalRequests } from './helpers';
import type { Page, BrowserContext } from '@playwright/test';

// Gerçek sunucu kodu (lisans-sunucu/) bellekteki SQLite üzerinde çalışır; tarayıcının sunucuya giden istekleri ona yönlenir.
const SERVER = 'https://optik-lisans.4d1a.workers.dev', SITE = 'http://127.0.0.1:3100,http://localhost:3100,app://optik';
const iso = (d: Date) => d.toISOString().slice(0, 10), plus = (n: number) => new Date(Date.now() + n * 864e5);
const sha = (s: string) => createHash('sha256').update(s).digest('base64url');
const SCHEMA = readFileSync('lisans-sunucu/sema.sql', 'utf8');

async function makeServer() {
  const mod: any = await import('../lisans-sunucu/src/index.js');
  const worker = mod.default && mod.default.fetch ? mod.default : mod.default.default;
  const db = new DatabaseSync(':memory:'); db.exec(SCHEMA);
  const stmt = (sql: string, args: any[] = []) => ({
    bind: (...a: any[]) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pub = publicKey.export({ format: 'jwk' }).x as string;
  const set = (ad: string, v: any) => db.prepare('INSERT OR REPLACE INTO ayar VALUES (?, ?)').run(ad, JSON.stringify(v));
  set('anahtar', { ozel: (privateKey.export({ format: 'der', type: 'pkcs8' }) as Buffer).toString('base64url'), acik: pub });
  const env: any = { IZINLI_KAYNAKLAR: SITE, DB: { prepare: (q: string) => stmt(q), batch: async (l: any[]) => { for (const x of l) await x.run(); } } };
  const call = (path: string, body: any, headers: Record<string, string> = {}, now?: Date) =>
    worker.fetch(new Request(SERVER + path, { method: 'POST', headers: { Origin: SERVER, ...headers }, body: JSON.stringify(body) }), env, {}, now) as Promise<Response>;
  // yönetici kurulumu: tek kullanımlık bağlantı → parola → oturum çerezi
  async function admin(parola = 'p'.repeat(43)) {
    set('kurulum', { ozet: sha('jeton-1'), son: Date.now() + 6e4 });
    const r = await call('/yonetim/kur', { jeton: 'jeton-1', tuz: 't'.repeat(32), parola });
    return { Cookie: r.headers.get('set-cookie')!.split(';')[0] };
  }
  let cookie: any = null;
  const give = async (o: any = {}) => {
    cookie = cookie || await admin();
    const r = await call('/yonetim/kaydet', { kurum: 'Deneme Dershanesi', ogrenci: 250, cihaz: 2, bitis: iso(plus(200)), ...o }, cookie);
    const j = await r.json(); if (r.status !== 200) throw new Error(j.hata);
    return j.lisans.kod as string;
  };
  const manage = async (path: string, body: any) => (await call('/yonetim/' + path, body, cookie)).json();
  return { worker, env, db, pub, set, call, admin, give, manage, sent: [] as any[], offline: false };
}
type Server = Awaited<ReturnType<typeof makeServer>>;

async function server(ctx: BrowserContext, srv?: Server) {
  const s = srv || await makeServer();
  await ctx.route('**/optik-okuma/kurum/lisans.js', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, body: (await res.text()).replace(/export const PUBLIC_KEYS = \[.*?\];/, `export const PUBLIC_KEYS = ['${s.pub}'];`) });
  });
  await ctx.route(SERVER + '/**', async (route) => {
    if (s.offline) return route.abort('internetdisconnected');
    const q = route.request(), method = q.method(), body = q.postData() || undefined;
    if (method === 'POST') s.sent.push(JSON.parse(body || '{}'));
    const r: Response = await s.worker.fetch(new Request(q.url(), { method, headers: await q.allHeaders(), body: method === 'POST' ? body : undefined }), s.env, {});
    await route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: r.status === 204 ? undefined : await r.text() });
  });
  return s;
}
async function open(page: Page, code: string) {
  await page.locator('#ku-lic-code').fill(code); await page.locator('#ku-lic-open').click();
}
const panel = async (page: Page) => { await page.goto('/optik-okuma/kurum/'); await page.locator('#tab-kurum').click(); };

test.describe('Optik okuma kurum lisansı', () => {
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
  async function exam(page: Page) {
    await page.locator('#tab-sinav').click(); await page.locator('#ex-new').click();
    await page.locator('#ex-ad').fill('Deneme'); await page.locator('#ex-n').fill('40'); await page.locator('#ex-keyA').fill(KEY);
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('kaydedildi');
    await page.locator('#tab-okuma').click();
  }

  test('anahtar tanımlı değilken sınır ve deneme kutusu yok', async ({ page }) => {
    await page.route('**/optik-okuma/kurum/lisans.js', async (route) => {
      const res = await route.fetch(); await route.fulfill({ response: res, body: (await res.text()).replace(/export const PUBLIC_KEYS = \[.*?\];/, 'export const PUBLIC_KEYS = [];') });
    });
    await used(page, 500);
    await page.goto('/optik-okuma/');
    await page.locator('#drop input[type=file]').setInputFiles(await sheet(page, '1001', 3));
    await expect(page.locator('#t-count')).toHaveText('1');
    await expect(page.locator('#trial')).toBeHidden();
  });

  test('tek sınav sayfası: örnekler sayılmaz, hak bitince okuma durur, sonuçlar kalır; hak panelle ortaktır', async ({ page, context }) => {
    const srv = await server(context); await used(page, 98);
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
    await page.locator('#trial a', { hasText: 'Lisans kodum var' }).click();
    await expect(page.locator('#ku-lic')).toBeVisible();
    await expect(page.locator('#ku-lic')).toContainText('100 kâğıtlık ücretsiz deneme bitti');
    await expect(page.locator('#kp-trial')).toBeVisible();
    // panelde yüklenen lisans tek sınav sayfasını da açar
    await expect(page.locator('#ku-lic-code')).toBeFocused();
    await open(page, await srv.give({ kurum: 'Büyük Kurs' }));
    await expect(page.locator('#ku-lic')).toContainText('Lisanslı: Büyük Kurs');
    await expect(page.locator('#kp-trial')).toBeHidden();
    await page.goto('/optik-okuma/');
    await page.locator('#drop input[type=file]').setInputFiles(files);
    await expect(page.locator('#t-count')).toHaveText('3');
    await expect(page.locator('#trial')).toBeHidden();
  });

  test('panel: aynı kâğıt iki kez sayılmaz, hak bitince okuma ve dosya aktarma durur, veri kilitlenmez', async ({ page }) => {
    await server(page.context()); await used(page, 98);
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

  test('panel: hak bitince okunmuş kâğıt yeniden okunur, ilk yeni kâğıtta durulur', async ({ page }) => {
    await server(page.context()); await used(page, 98);
    await page.goto('/optik-okuma/kurum/'); await exam(page);
    const a = await sheet(page, '1001', 3), b = await sheet(page, '1002', 4), c = await sheet(page, '1003', 5), d = await sheet(page, '1004', 6);
    const input = page.locator('#rd-drop input[type=file]'), used2 = () => page.evaluate(() => localStorage.getItem('optik-deneme'));
    await input.setInputFiles([a, b]); await expect(page.locator('#rd-rows tr')).toHaveCount(2); await expect.poll(used2).toBe('100');
    await input.setInputFiles(a); await expect(page.locator('#rd-rows tr')).toHaveCount(3);
    await expect(page.locator('#kp-error')).toBeHidden();
    // iz kaydı olmayan (güncellemeden önce okunmuş) kâğıt sınavdaki kaydından tanınır
    await page.evaluate(() => localStorage.removeItem('optik-deneme-iz')); await page.reload(); await page.locator('#tab-okuma').click();
    await input.setInputFiles([a, c, b, d]);
    await expect(page.locator('#kp-error')).toContainText('ücretsiz deneme bitti');
    await expect(page.locator('#kp-error')).toContainText('1003.png');
    await expect(page.locator('#rd-rows tr')).toHaveCount(2); // 1001, 1002; dosyalar ada göre sıralanır
    expect(await used2()).toBe('100');
    await page.locator('#tab-sonuc').click(); await expect(page.locator('#rs-rows tr')).toHaveCount(2);
  });

  test('tek sınav sayfası: hak bitince aynı dosya yeniden okunur, yeni kâğıt okunmaz', async ({ page }) => {
    await server(page.context()); await used(page, 99);
    await page.goto('/optik-okuma/');
    const a = await sheet(page, '1001', 3), b = await sheet(page, '1002', 4), input = page.locator('#drop input[type=file]');
    await input.setInputFiles(a); await expect(page.locator('#status')).toContainText('1 sayfa okundu.');
    await expect(page.locator('#trial')).toContainText('ücretsiz deneme bitti');
    await page.reload(); await input.setInputFiles(a); await expect(page.locator('#t-count')).toHaveText('1');
    await expect(page.locator('#error')).toBeHidden();
    await input.setInputFiles(b); await expect(page.locator('#error')).toContainText('ücretsiz deneme bitti');
    await expect(page.locator('#t-count')).toHaveText('1');
  });

  test('lisans kodu: açılır, kalıcı olur, bilgisayar sınırı uygulanır, bırakılınca başka bilgisayar kullanır, çevrimdışı çalışır', async ({ browser }) => {
    const srv = await makeServer(), code = await srv.give({ kurum: 'Tek PC Kursu', ogrenci: 100, cihaz: 1 });
    expect(code).toMatch(/^4D1A(-[0-9A-HJKMNP-TV-Z]{4}){4}$/);
    const ctxA = await browser.newContext(), ctxB = await browser.newContext();
    await server(ctxA, srv); await server(ctxB, srv);
    const a = await ctxA.newPage(), b = await ctxB.newPage();
    await panel(a);
    await expect(a.locator('#ku-lic')).toContainText('Lisans yok');
    await open(a, '4D1A-0000'); await expect(a.locator('#kp-error')).toContainText('eksik ya da yanlış yazılmış');
    await open(a, '4D1A-0000-0000-0000-0000'); await expect(a.locator('#kp-error')).toContainText('bulunamadı');
    srv.sent.length = 0;
    await open(a, code.toLowerCase().replace(/-/g, ' ')); // elle, küçük harfle ve boşlukla yazılmış kod
    await expect(a.locator('#ku-lic')).toContainText('Lisanslı: Tek PC Kursu · 100 öğrenciye kadar');
    // sunucuya yalnızca kod ve rastgele bilgisayar kimliği gider
    expect(Object.keys(srv.sent[0]).sort()).toEqual(['cihaz', 'kod']);
    expect(srv.sent[0].cihaz).toMatch(/^[A-Za-z0-9_-]{16,64}$/);

    await panel(b); await open(b, code);
    await expect(b.locator('#kp-error')).toContainText('Bu lisans 1 bilgisayarda kullanılıyor');
    await expect(b.locator('#ku-lic')).toContainText('Lisans yok');

    srv.offline = true;
    await a.reload(); await a.locator('#tab-kurum').click();
    await expect(a.locator('#ku-lic')).toContainText('Lisanslı: Tek PC Kursu');
    // çevrimdışıyken bırakılamaz: bilgisayar hakkı sunucuda takılı kalmasın
    await a.locator('#ku-lic-del').click(); await a.locator('#ku-lic-del').click();
    await expect(a.locator('#kp-error')).toContainText('Lisans bırakılamadı');
    srv.offline = false;
    await a.reload(); await a.locator('#tab-kurum').click();
    await a.locator('#ku-lic-del').click(); await a.locator('#ku-lic-del').click();
    await expect(a.locator('#ku-lic')).toContainText('Lisans yok');

    await open(b, code); await expect(b.locator('#ku-lic')).toContainText('Lisanslı: Tek PC Kursu');
    // belge başka bilgisayara kopyalanamaz
    const token = await b.evaluate(() => localStorage.getItem('optik-lisans-belge'));
    expect(await a.evaluate(async (t) => (await (await import('/optik-okuma/kurum/lisans.js')).verifyToken(t)).durum, token)).toBe('gecersiz');
    const later = await b.evaluate(async (t) => { const M = await import('/optik-okuma/kurum/lisans.js'), on = (n: number) => M.verifyToken(t, M.PUBLIC_KEYS, new Date(Date.now() + n * 864e5)); return [await on(3), await on(8), await on(47), await on(210)]; }, token);
    expect(later.map((v: any) => v.durum)).toEqual(['gecerli', 'gecerli', 'yenilenmeli', 'suresi-doldu']);
    expect([later[0].renew, later[1].renew]).toEqual([false, true]);
    await ctxA.close(); await ctxB.close();
  });

  test('uzatma ve iptal programa kendiliğinden ulaşır; geçersiz kod yüklü lisansı bozmaz; bağlantıdaki kod alana yazılır', async ({ page, context }) => {
    const srv = await server(context); const code = await srv.give({ kurum: 'Uzayan Kurs', ogrenci: 100 });
    await page.goto('/optik-okuma/kurum/#lisans=' + code);
    await expect(page.locator('#ku-lic-code')).toHaveValue(code);
    await expect.poll(() => new URL(page.url()).hash).toMatch(/^#(lisans|kurum)$/); // kod adres çubuğunda kalmaz
    await expect(page.locator('#ku-lic')).toContainText('Lisans yok'); // kendiliğinden açılmaz
    await page.locator('#ku-lic-open').click();
    await expect(page.locator('#ku-lic')).toContainText('100 öğrenciye kadar');
    await open(page, '4D1A-1111-1111-1111-1111');
    await expect(page.locator('#kp-error')).toContainText('bulunamadı');
    await expect(page.locator('#ku-lic')).toContainText('Lisanslı: Uzayan Kurs');
    // sekiz gün sonra: yenileme yeni sınırı getirir
    await srv.manage('kaydet', { kod: code, kurum: 'Uzayan Kurs', ogrenci: 400, cihaz: 2, bitis: iso(plus(500)) });
    const age = () => page.addInitScript(() => { const D = Date, off = 8 * 864e5; (window as any).Date = class extends D { constructor(...a: any[]) { if (a.length) super(...(a as [any])); else super(D.now() + off); } static now() { return D.now() + off; } }; });
    await age(); await page.reload(); await page.locator('#tab-kurum').click();
    await expect(page.locator('#ku-lic')).toContainText('400 öğrenciye kadar');
    await srv.manage('iptal', { kod: code, iptal: true });
    await page.reload(); await page.locator('#tab-kurum').click();
    await expect(page.locator('#ku-lic')).toContainText('iptal edilmiş');
  });

  test('süresi dolan lisans okumayı durdurur; denemede öğrenci sınırı yok, lisansta paket sınırı uygulanır', async ({ page, context }) => {
    const srv = await server(context), code = await srv.give({ ogrenci: 62 });
    await used(page, 100); await page.goto('/optik-okuma/kurum/');
    const csv = (from: number, n: number, sinif = '9-A') => ({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('No;Ad Soyad;Sınıf\n' + Array.from({ length: n }, (_, i) => `${from + i};Öğrenci ${from + i};${sinif}`).join('\n') + '\n') });
    const info = page.locator('#st-import-info');
    await page.locator('#st-file').setInputFiles(csv(1000, 60)); await expect(info).toContainText('60 öğrenci eklendi');
    await page.locator('#st-file').setInputFiles(csv(3000, 5, 'Mezun 2026')); await expect(info).toContainText('5 öğrenci eklendi');
    await page.locator('#tab-kurum').click(); await open(page, code);
    await expect(page.locator('#ku-lic')).toContainText('62 öğrenciye kadar');
    await expect(page.locator('#kp-trial')).toBeHidden();
    await page.locator('#tab-ogrenci').click();
    await page.locator('#st-file').setInputFiles(csv(1000, 65)); await expect(info).toContainText('2 öğrenci eklendi, 60 öğrenci güncellendi');
    await expect(info).toContainText('3 öğrenci eklenmedi: lisansınız 62 öğrenciye kadar');
    await page.locator('#st-no').fill('2000'); await page.locator('#st-ad').fill('Fazla Öğrenci'); await page.locator('#st-save').click();
    await expect(page.locator('#kp-error')).toContainText('Yeni öğrenci eklenemedi');
    // süre biter: sunucudaki bitiş tarihi de geçmiştir
    await srv.manage('kaydet', { kod: code, kurum: 'Deneme Dershanesi', ogrenci: 62, cihaz: 2, bitis: '2026-01-01' });
    await page.evaluate(() => localStorage.removeItem('optik-lisans-belge')); await page.reload();
    await expect(page.locator('#kp-trial')).toContainText('süresi 01.01.2026 tarihinde doldu');
    await expect(page.locator('#kp-trial')).toContainText('deneme bitti');
  });

  test('sunucu: yönetim oturumsuz ve başka siteden kullanılamaz; kurulum bağlantısı bir kez çalışır; parola oturumları yeniler', async () => {
    const s = await makeServer(), code = await s.give({ cihaz: 1 }), st = async (r: Promise<Response>) => (await r).status;
    for (const p of ['liste', 'kaydet', 'iptal', 'bosalt']) expect(await st(s.call('/yonetim/' + p, { kod: code, iptal: true }))).toBe(401);
    expect(await st(s.call('/yonetim/constructor', {}))).toBe(404);
    expect(await st(s.call('/yonetim/kur', { jeton: 'jeton-1', tuz: 't'.repeat(32), parola: 'x'.repeat(43) }))).toBe(403);
    expect(await st(s.call('/yonetim/giris', { parola: 'y'.repeat(43) }))).toBe(403);
    const login = await s.call('/yonetim/giris', { parola: 'p'.repeat(43) }), cookie = { Cookie: login.headers.get('set-cookie')!.split(';')[0] };
    expect(login.headers.get('set-cookie')).toMatch(/Secure; HttpOnly; SameSite=Strict/);
    expect(await st(s.call('/yonetim/liste', {}, cookie))).toBe(200);
    expect(await st(s.call('/yonetim/liste', {}, { ...cookie, Origin: 'https://araclar.4d1a.com' }))).toBe(403);
    expect(await st(s.call('/yonetim/liste', {}, cookie, plus(1)))).toBe(401);
    expect(await st(s.call('/yonetim/liste', {}, { Cookie: cookie.Cookie.replace(/=\d/, '=9') }))).toBe(401);
    await s.admin('z'.repeat(43)); // yeni parola: eski oturum kapanır
    expect(await st(s.call('/yonetim/liste', {}, cookie))).toBe(401);
    // aynı anda gelen iki bilgisayardan yalnız biri
    const both = await Promise.all(['a', 'b'].map((c) => st(s.call('/etkinlestir', { kod: code, cihaz: c.repeat(24) }))));
    expect(both.sort()).toEqual([200, 409]);
    const cors = async (o: string) => (await s.worker.fetch(new Request(SERVER + '/etkinlestir', { method: 'OPTIONS', headers: { Origin: o } }), s.env)).headers.get('Access-Control-Allow-Origin');
    expect(await cors('app://optik')).toBe('app://optik'); expect(await cors('https://baska.example')).toBeNull();
    expect((await s.call('/etkinlestir', { kod: code, cihaz: 'a'.repeat(24) }, { Origin: 'app://optik' })).headers.get('Access-Control-Allow-Origin')).toBe('app://optik');
    const guess = (now?: Date) => st(s.call('/yonetim/giris', { parola: 'y'.repeat(43) }, {}, now));
    const codes = await Promise.all(Array.from({ length: 150 }, () => guess())); // eşzamanlı denemeler de sayılır
    expect(codes.filter((c) => c === 403).length).toBeLessThanOrEqual(100); expect(await guess()).toBe(429); expect(await guess(new Date(Date.now() + 16 * 6e4))).toBe(403);
    s.env.HIZ = { limit: async () => ({ success: false }) };
    expect(await st(s.call('/yonetim/giris', { parola: 'p'.repeat(43) }))).toBe(429);
  });

  test('yönetim sayfası: parola belirlenir, kod verilir, düzenlenir, iptal edilir; yeniden giriş; 360 px taşma yok', async ({ page, context }) => {
    const s = await server(context); s.set('kurulum', { ozet: sha('gizli-jeton'), son: Date.now() + 6e4 });
    const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (/Content Security/.test(m.text())) errors.push(m.text()); });
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(SERVER + '/yonetim#kur=gizli-jeton');
    await page.locator('#parola').fill('kisa'); await page.locator('#tekrar').fill('kisa'); await page.locator('#giris button').click();
    await expect(page.locator('#mesaj')).toContainText('en az 12 karakter');
    const pass = 'uzun-bir-deneme-parolasi';
    await page.locator('#parola').fill(pass); await page.locator('#tekrar').fill(pass); await page.locator('#giris button').click();
    await expect(page.locator('#panel')).toBeVisible();
    expect(JSON.stringify(s.sent)).not.toContain(pass);
    await page.locator('#kurum').fill('<b>Örnek</b> Kurs Merkezi'); await page.locator('#paket').selectOption('250'); await expect(page.locator('#ogrenci')).toHaveValue('250'); await page.locator('#kaydet').click();
    await expect(page.locator('#sonuc-kod')).toHaveText(/^4D1A-/);
    const code = await page.locator('#sonuc-kod').innerText();
    expect(await page.locator('#sonuc-mesaj').inputValue()).toContain('#lisans=' + code);
    await expect(page.locator('#liste li strong')).toHaveText('<b>Örnek</b> Kurs Merkezi');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await page.getByRole('button', { name: 'Düzenle / uzat' }).click();
    await page.locator('#ogrenci').fill('450'); await page.locator('#kaydet').click();
    await expect(page.locator('#liste')).toContainText('450 öğrenci');
    expect(await (await s.call('/etkinlestir', { kod: code, cihaz: 'c'.repeat(24) })).json()).toHaveProperty('belge');
    await page.reload();
    await expect(page.locator('#liste')).toContainText('1/2 bilgisayar');
    await page.getByRole('button', { name: 'Bilgisayarları sıfırla' }).click(); await page.getByRole('button', { name: 'Sıfırlansın mı? Evet' }).click();
    await expect(page.locator('#liste')).toContainText('0/2 bilgisayar');
    await page.getByRole('button', { name: 'İptal et' }).click(); await page.getByRole('button', { name: 'İptal edilsin mi? Evet' }).click();
    await expect(page.locator('#liste')).toContainText('İptal edildi');
    expect((await s.call('/etkinlestir', { kod: code, cihaz: 'c'.repeat(24) })).status).toBe(403);
    await page.locator('#cikis').click(); await expect(page.locator('#giris')).toBeVisible();
    await page.locator('#parola').fill('yanlis-bir-parola'); await page.locator('#giris button').click();
    await expect(page.locator('#mesaj')).toContainText('Parola yanlış');
    await page.locator('#parola').fill(pass); await page.locator('#giris button').click();
    await expect(page.locator('#liste')).toContainText('Kurs Merkezi');
    expect(errors).toEqual([]);
  });

  test('lisanssız kullanımda lisans sunucusuna istek gitmez', async ({ page }) => {
    const external = trackExternalRequests(page);
    await panel(page); await expect(page.locator('#ku-lic')).toContainText('Lisans yok');
    expect(external).toEqual([]);
  });
});
