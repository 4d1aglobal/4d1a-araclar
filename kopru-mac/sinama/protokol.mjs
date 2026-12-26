// Çalışan sınama köprüsünü panelin kullandığı kopru.js'in kendisiyle dener; sonra güvenlik denetimlerini yoklar.
// Çalıştırma: node kopru-mac/sinama/protokol.mjs (köprü sınama derlemesiyle açık olmalı)
import assert from 'node:assert/strict';
import http from 'node:http';

const depo = new Map();
globalThis.localStorage = { getItem: (k) => depo.get(k) ?? null, setItem: (k, v) => depo.set(k, String(v)) };
const PORT = 47115;
/** Origin ve Host'u serbestçe verebilen ham istek (fetch bunları değiştirtmez). */
function istek(path, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((res, rej) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path, method, headers: { Host: `127.0.0.1:${PORT}`, ...headers, ...(body ? { 'Content-Length': Buffer.byteLength(body) } : {}) } }, (y) => {
      const p = []; y.on('data', (d) => p.push(d)); y.on('end', () => res({ status: y.statusCode, headers: y.headers, body: Buffer.concat(p) }));
    });
    r.on('error', rej); r.end(body);
  });
}
let origin = 'https://araclar.4d1a.com';
globalThis.fetch = async (url, o = {}) => {
  const y = await istek(new URL(url).pathname, { method: o.method, headers: { ...o.headers, Origin: origin }, body: o.body });
  assert.equal(y.headers['access-control-allow-origin'], origin);
  return new Response(y.status === 204 ? null : y.body, { status: y.status, headers: { 'Content-Type': y.headers['content-type'] || '' } });
};
const { bridgeStatus, bridgePair, bridgeCaps, bridgeScan } = await import('../../web/optik-okuma/kopru.js');
const O = { Origin: 'https://araclar.4d1a.com' };

for (let i = 0; i < 50; i++) { try { await istek('/durum'); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }

if (process.argv[2] === 'red') { // kullanıcı "Hayır" derse
  await assert.rejects(bridgePair(), /onaylanmadı/);
  assert.equal((await bridgeStatus()).eslesik, false);
  console.log('Eşleştirme reddi: tamam'); process.exit(0);
}

// eşleştirmeden önce ne cihaz listesi ne tarama
let st = await bridgeStatus();
assert.equal(st.eslesik, false); assert.equal(st.cihazlar, undefined);
for (const [m, p] of [['POST', '/tara'], ['POST', '/yetenek'], ['GET', '/is/abcdef123456']]) assert.equal((await istek(p, { method: m, headers: O, body: m === 'POST' ? '{}' : undefined })).status, 401);
await bridgePair();
st = await bridgeStatus();
assert.equal(st.eslesik, true); assert.equal(st.cihazlar[0].ad, 'Sahte besleyici ğüşİ "x"');
assert.deepEqual(await bridgeCaps('icc:tam'), { besleyici: true, cift: true, bos: true });
assert.deepEqual(await bridgeCaps('icc:cam'), { besleyici: false, cift: false, bos: false });
await assert.rejects(bridgeCaps('icc:yok'), /bulunamadı/);

async function tara(o) {
  const s = []; await bridgeScan({ dpi: 200, renk: 'gri', cift: false, bos: true, cihaz: 'icc:tam', ...o }, async (b) => s.push(Buffer.from(await b.arrayBuffer())));
  for (const j of s) { assert.equal(j.readUInt16BE(0), 0xffd8); assert.equal(j.readUInt16BE(j.length - 2), 0xffd9); }
  return s;
}
assert.equal((await tara({})).length, 3);
assert.equal((await tara({ renk: 'renkli' })).length, 3);
assert.equal((await tara({ cift: true })).length, 3, 'boş arka yüzler atılmalı');
assert.equal((await tara({ cift: true, bos: false })).length, 6, 'istenmedikçe sayfa atılmamalı');
await assert.rejects(tara({ cihaz: 'icc:sikisik' }), /2\. sayfadan sonra yarıda kaldı: Kâğıt sıkıştı\./);
await assert.rejects(tara({ cihaz: 'icc:bosdeste' }), /hepsi boş/);

// aynı anda tek tarama; silinen iş geri gelmez
const K = { ...O, 'X-Kopru-Anahtar': depo.get('optik-kopru-anahtar') };
const { is } = JSON.parse((await istek('/tara', { method: 'POST', headers: K, body: '{"cihaz":"icc:tam"}' })).body);
assert.equal((await istek('/tara', { method: 'POST', headers: K, body: '{}' })).status, 409);
assert.equal((await istek(`/is/${is}`, { method: 'DELETE', headers: K })).status, 204);
await new Promise((r) => setTimeout(r, 1800));
assert.equal((await istek(`/is/${is}`, { headers: K })).status, 404);

// güvenlik: yabancı Host, yabancı/eksik Origin, yanlış anahtar, başka adresin anahtarı
assert.equal((await istek('/durum', { headers: { ...K, Host: `kotu.example:${PORT}` } })).status, 403);
for (const kotu of ['https://kotu.example', 'https://araclar.4d1a.com.kotu.example', 'http://araclar.4d1a.com', 'http://localhost:3000', 'null', 'app://baska']) {
  const y = await istek('/durum', { headers: { ...K, Origin: kotu } });
  assert.equal(y.status, 403, kotu); assert.equal(y.headers['access-control-allow-origin'], undefined);
}
assert.equal((await istek('/durum')).status, 403);
assert.equal(JSON.parse((await istek('/durum', { headers: { ...O, 'X-Kopru-Anahtar': 'yanlis' } })).body).eslesik, false);
assert.equal(JSON.parse((await istek('/durum', { headers: { ...K, Origin: 'app://optik' } })).body).eslesik, false);
const on = await istek('/tara', { method: 'OPTIONS', headers: O });
assert.equal(on.status, 204); assert.match(on.headers['access-control-allow-headers'], /X-Kopru-Anahtar/);
assert.equal(on.headers['access-control-allow-private-network'], 'true');

// kurulu programın oturum anahtarı: soru sorulmadan geçer, ama yalnızca programın kendi adresinde
const OTURUM = process.env.OTURUM_ANAHTARI;
assert.ok(OTURUM, 'OTURUM_ANAHTARI verilmeli');
assert.equal(JSON.parse((await istek('/durum', { headers: { ...O, 'X-Kopru-Anahtar': OTURUM } })).body).eslesik, false);
origin = 'app://optik'; depo.clear(); depo.set('optik-kopru-anahtar', OTURUM);
assert.equal((await bridgeStatus()).eslesik, true);
assert.equal((await tara({})).length, 3);
console.log('Protokol ve güvenlik: tamam');
