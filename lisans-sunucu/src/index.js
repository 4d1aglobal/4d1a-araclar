// 4D1A Optik Okuma lisans sunucusu (Cloudflare Worker + D1). Tablolar: ../sema.sql
// 1) Kurumun yazdığı lisans kodunu, bilgisayar sınırını aşmadan bilgisayara bağlar ve imzalı belge verir.
// 2) /yonetim: yalnız 4D1A'nın parolayla girdiği sayfa; lisans kodu üretir, uzatır, iptal eder.
// Programdan yalnızca lisans kodu ve rastgele cihaz kimliği gelir. Öğrenci verisi ve kâğıt gelmez, IP adresi kaydedilmez.
//
//   POST /etkinlestir {kod, cihaz} → {belge}        POST /birak {kod, cihaz} → {tamam}        GET /durum → {surum}
import { HTML, CSS, JS } from './yonetim.js';

export const SURUM = '2.0.0';
const BELGE_GUN = 45;               // internetsiz çalışma süresi; program internet varken haftada bir yeniler
const OTURUM_SAAT = 12;
const DENEME_SINIRI = 100, DENEME_MS = 15 * 6e4;
const HARFLER = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';   // I, L, O, U yok: elle yazarken karışmaz
const enc = new TextEncoder();

const b64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const sha = async (s) => b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const gun = (d) => d.toISOString().slice(0, 10);
const tarihMi = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && gun(new Date(s)) === s;
const esit = (a, b) => { let f = a.length ^ b.length; for (let i = 0; i < a.length; i++) f |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1)); return f === 0; };
class Hata extends Error { constructor(kod, mesaj) { super(mesaj); this.kod = kod; } }

/** Yazılan kodu sadeleştirir (tire, boşluk, küçük harf, O/0, I/1); biçim yanlışsa ''. */
export function kodDuzelt(s) {
  const t = String(s || '').replace(/[ıi]/gi, '1').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^4D1A(?=.{16}$)/, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return new RegExp(`^[${HARFLER}]{16}$`).test(t) ? t : '';
}
const kodYaz = (k) => `4D1A-${k.match(/.{4}/g).join('-')}`;
const rastgele = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => HARFLER[b & 31]).join('');

const ayar = async (env, ad) => { const r = await env.DB.prepare('SELECT deger FROM ayar WHERE ad = ?').bind(ad).first(); return r ? JSON.parse(r.deger) : null; };
const ayarYaz = (env, ad, v) => env.DB.prepare('INSERT INTO ayar (ad, deger) VALUES (?1, ?2) ON CONFLICT (ad) DO UPDATE SET deger = ?2').bind(ad, JSON.stringify(v));

async function lisansBul(env, g) {
  const kod = kodDuzelt(g.kod);
  if (!kod) throw new Hata(400, 'Lisans kodu eksik ya da yanlış yazılmış. Kod 4D1A-XXXX-XXXX-XXXX-XXXX biçimindedir.');
  const l = await env.DB.prepare('SELECT * FROM lisans WHERE kod = ?').bind(kod).first();
  if (!l) throw new Hata(404, 'Bu lisans kodu bulunamadı. Kodu denetleyip tekrar yazın.');
  return l;
}
function cihazAl(g) {
  const id = String(g.cihaz || '');
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(id)) throw new Hata(400, 'Bilgisayar kimliği geçersiz.');
  return id;
}

async function etkinlestir(env, g, now) {
  const id = cihazAl(g), l = await lisansBul(env, g), t = gun(now);
  if (l.iptal) throw new Hata(403, 'Bu lisans iptal edilmiş. 4D1A ile iletişime geçin.');
  if (t > l.bitis) throw new Hata(403, `Lisansın süresi ${l.bitis.split('-').reverse().join('.')} tarihinde doldu. Yenilemek için 4D1A ile iletişime geçin.`);
  const var_ = await env.DB.prepare('SELECT son FROM cihaz WHERE kod = ? AND id = ?').bind(l.kod, id).first();
  if (var_) { if (var_.son !== t) await env.DB.prepare('UPDATE cihaz SET son = ? WHERE kod = ? AND id = ?').bind(t, l.kod, id).run(); }
  else {
    // sayım ve ekleme tek komutta: aynı anda gelen iki bilgisayar sınırı aşamaz
    const r = await env.DB.prepare('INSERT INTO cihaz (kod, id, ilk, son) SELECT ?1, ?2, ?3, ?3 WHERE (SELECT COUNT(*) FROM cihaz WHERE kod = ?1) < ?4').bind(l.kod, id, t, l.cihaz).run();
    if (!r.meta.changes) throw new Hata(409, `Bu lisans ${l.cihaz} bilgisayarda kullanılıyor. Kullanmadığınız bir bilgisayarda "Bu bilgisayarda lisansı bırak" düğmesine basın ya da 4D1A ile iletişime geçin.`);
  }
  const a = await ayar(env, 'anahtar'), son = gun(new Date(now.getTime() + BELGE_GUN * 864e5));
  const json = enc.encode(JSON.stringify({ t: '4d1a-optik-lisans', v: 2, no: l.no, kurum: l.kurum, ogrenci: l.ogrenci, bitis: l.bitis, cihaz: id, verildi: now.toISOString(), gecerli: son < l.bitis ? son : l.bitis }));
  const key = await crypto.subtle.importKey('pkcs8', unb64u(a.ozel), { name: 'Ed25519' }, false, ['sign']);
  return { belge: `${b64u(json)}.${b64u(await crypto.subtle.sign({ name: 'Ed25519' }, key, json))}` };
}
async function birak(env, g) {
  const id = cihazAl(g), l = await lisansBul(env, g);
  await env.DB.prepare('DELETE FROM cihaz WHERE kod = ? AND id = ?').bind(l.kod, id).run();
  return { tamam: true };
}

/* ---------- yönetim ---------- */
const imzala = async (sir, s) => b64u(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', enc.encode(sir), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), enc.encode(s)));
async function oturumAc(env, now) {
  const son = String(now.getTime() + OTURUM_SAAT * 36e5), sir = await ayar(env, 'oturum');
  return `__Host-oturum=${son}.${await imzala(sir, son)}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${OTURUM_SAAT * 3600}`;
}
async function oturumVar(req, env, now) {
  const m = /(?:^|;\s*)__Host-oturum=(\d+)\.([\w-]+)/.exec(req.headers.get('Cookie') || ''), sir = m && Number(m[1]) > now.getTime() ? await ayar(env, 'oturum') : null;
  return !!sir && esit(m[2], await imzala(sir, m[1]));
}
const gorunum = (l) => ({ kod: kodYaz(l.kod), no: l.no, kurum: l.kurum, ogrenci: l.ogrenci, cihaz: l.cihaz, bitis: l.bitis, iptal: !!l.iptal, notu: l.notu, kullanilan: l.kullanilan || 0 });

// Parola sunucuya hiç gelmez: tarayıcı PBKDF2 ile türetir, sunucu yalnız türetilmişin özetini saklar.
const turetilmis = (g) => { const p = String(g.parola || ''); if (!/^[\w-]{43}$/.test(p)) throw new Hata(400, 'Parola okunamadı.'); return p; };
const yonetim = {
  async durum(env, g, now, giris) { const y = await ayar(env, 'yonetici'); return { giris, tuz: y ? y.tuz : null }; },
  async kur(env, g, now) {
    const k = await ayar(env, 'kurulum'), p = turetilmis(g);
    if (!k || now.getTime() > k.son || !esit(k.ozet, await sha(String(g.jeton || '')))) throw new Hata(403, 'Bu kurulum bağlantısı geçersiz ya da kullanılmış. Yeni bağlantı isteyin.');
    if (!/^[\w-]{20,64}$/.test(g.tuz || '')) throw new Hata(400, 'Parola okunamadı.');
    // yeni parola eski oturumları da kapatır
    await env.DB.batch([ayarYaz(env, 'yonetici', { tuz: g.tuz, ozet: await sha(p) }), ayarYaz(env, 'oturum', b64u(crypto.getRandomValues(new Uint8Array(32)))), env.DB.prepare("DELETE FROM ayar WHERE ad = 'kurulum'")]);
    return { cerez: await oturumAc(env, now) };
  },
  async giris(env, g, now) {
    // Deneme, parola denetlenmeden önce tek komutla sayılır: aynı anda gelen istekler de adres değiştirenler de sınırı aşamaz
    const p = turetilmis(g), pencere = `deneme:${Math.floor(now.getTime() / DENEME_MS)}`;
    const d = await env.DB.prepare("INSERT INTO ayar (ad, deger) VALUES (?, '1') ON CONFLICT (ad) DO UPDATE SET deger = CAST(deger AS INTEGER) + 1 RETURNING deger").bind(pencere).first();
    if (Number(d.deger) > DENEME_SINIRI) throw new Hata(429, 'Çok fazla yanlış parola denendi. 15 dakika sonra tekrar deneyin.');
    const y = await ayar(env, 'yonetici');
    if (!y || !esit(y.ozet, await sha(p))) throw new Hata(403, 'Parola yanlış.');
    await env.DB.prepare("DELETE FROM ayar WHERE ad LIKE 'deneme%'").run();
    return { cerez: await oturumAc(env, now) };
  },
  async cikis() { return { cerez: '__Host-oturum=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0' }; },
  async liste(env) {
    const r = await env.DB.prepare('SELECT l.*, (SELECT COUNT(*) FROM cihaz c WHERE c.kod = l.kod) AS kullanilan FROM lisans l ORDER BY olusturma DESC LIMIT 2000').all();
    return { lisanslar: r.results.map(gorunum) };
  },
  async kaydet(env, g, now) {
    const kurum = String(g.kurum || '').trim().slice(0, 120), ogrenci = Number(g.ogrenci), cihaz = Number(g.cihaz), bitis = String(g.bitis || ''), notu = String(g.notu || '').trim().slice(0, 300);
    if (!kurum) throw new Hata(400, 'Kurum adını yazın.');
    if (!Number.isInteger(ogrenci) || ogrenci < 1 || ogrenci > 100000) throw new Hata(400, 'Öğrenci sayısını 1 ile 100.000 arasında yazın.');
    if (!Number.isInteger(cihaz) || cihaz < 1 || cihaz > 500) throw new Hata(400, 'Bilgisayar sayısını 1 ile 500 arasında yazın.');
    if (!tarihMi(bitis)) throw new Hata(400, 'Bitiş tarihini seçin.');
    let kod;
    if (g.kod) {
      kod = (await lisansBul(env, g)).kod;
      await env.DB.prepare('UPDATE lisans SET kurum = ?, ogrenci = ?, cihaz = ?, bitis = ?, notu = ? WHERE kod = ?').bind(kurum, ogrenci, cihaz, bitis, notu, kod).run();
    } else {
      if (bitis < gun(now)) throw new Hata(400, 'Bitiş tarihi geçmişte olamaz.');
      kod = rastgele(16);
      await env.DB.prepare('INSERT INTO lisans (kod, no, kurum, ogrenci, cihaz, baslangic, bitis, notu, olusturma) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(kod, `L-${now.getUTCFullYear()}-${rastgele(6)}`, kurum, ogrenci, cihaz, gun(now), bitis, notu, now.toISOString()).run();
    }
    return { lisans: gorunum(await env.DB.prepare('SELECT l.*, (SELECT COUNT(*) FROM cihaz c WHERE c.kod = l.kod) AS kullanilan FROM lisans l WHERE kod = ?').bind(kod).first()) };
  },
  async iptal(env, g) { const l = await lisansBul(env, g); await env.DB.prepare('UPDATE lisans SET iptal = ? WHERE kod = ?').bind(g.iptal ? 1 : 0, l.kod).run(); return { tamam: true }; },
  async bosalt(env, g) { const l = await lisansBul(env, g); await env.DB.prepare('DELETE FROM cihaz WHERE kod = ?').bind(l.kod).run(); return { tamam: true }; },
};
const ACIK_ISLEMLER = ['durum', 'kur', 'giris'];

const GUVENLIK = {
  'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow', 'Strict-Transport-Security': 'max-age=31536000',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
};
const SAYFALAR = { '/yonetim': [HTML, 'text/html'], '/yonetim.css': [CSS, 'text/css'], '/yonetim.js': [JS, 'text/javascript'] };

export default {
  async fetch(req, env, ctx, now = new Date()) {
    const url = new URL(req.url), yol = url.pathname, origin = req.headers.get('Origin') || '';
    const h = { ...GUVENLIK, 'Content-Type': 'application/json; charset=utf-8', Vary: 'Origin' };
    const yanit = (kod, body, ek) => new Response(body === null ? null : JSON.stringify(body), { status: kod, headers: { ...h, ...ek } });
    if (req.method === 'GET') {
      if (SAYFALAR[yol]) return new Response(SAYFALAR[yol][0], { headers: { ...GUVENLIK, 'Content-Type': `${SAYFALAR[yol][1]}; charset=utf-8` } });
      return yol === '/durum' ? yanit(200, { surum: SURUM }) : yanit(404, { hata: 'Sayfa bulunamadı.' });
    }
    const program = yol === '/etkinlestir' || yol === '/birak';
    if (program && String(env.IZINLI_KAYNAKLAR || '').split(',').includes(origin)) Object.assign(h, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' });
    if (req.method === 'OPTIONS') return yanit(204, null);
    try {
      const islem = yol.startsWith('/yonetim/') ? yol.slice(9) : '';
      if (req.method !== 'POST' || !(program || Object.hasOwn(yonetim, islem))) throw new Hata(404, 'Bilinmeyen istek.');
      if (!program && origin !== url.origin) throw new Hata(403, 'Bu istek yalnız yönetim sayfasından yapılabilir.');
      // IP yalnızca bir dakikalık hız sınırı için kullanılır, kaydedilmez
      if (env.HIZ && !(await env.HIZ.limit({ key: `${program ? 'p' : islem === 'giris' || islem === 'kur' ? 'g' : 'y'}:${req.headers.get('CF-Connecting-IP') || ''}` })).success) throw new Hata(429, 'Çok fazla deneme yapıldı. Bir dakika bekleyip tekrar deneyin.');
      const text = await req.text(); let g;
      try { g = text.length <= 8192 && JSON.parse(text); } catch { /* aşağıda */ }
      if (!g || typeof g !== 'object') throw new Hata(400, 'İstek okunamadı.');
      if (program) return yanit(200, await (yol === '/birak' ? birak(env, g) : etkinlestir(env, g, now)));
      const giris = await oturumVar(req, env, now);
      if (!giris && !ACIK_ISLEMLER.includes(islem)) throw new Hata(401, 'Oturum kapandı. Yeniden giriş yapın.');
      const { cerez, ...r } = await yonetim[islem](env, g, now, giris);
      return yanit(200, r, cerez ? { 'Set-Cookie': cerez } : {});
    } catch (e) {
      if (e instanceof Hata) return yanit(e.kod, { hata: e.message });
      console.error(e); return yanit(500, { hata: 'Lisans sunucusunda bir hata oluştu. Biraz sonra tekrar deneyin.' });
    }
  },
};
