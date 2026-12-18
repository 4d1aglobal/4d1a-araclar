// Etkinleştirme belgesini imzalayacak Ed25519 anahtar çiftini üretir. Özel anahtarı yalnızca Worker gizli değerine girin.
const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const b64u = (b) => Buffer.from(b).toString('base64url');
console.log('ÖZEL (npx wrangler secret put JETON_OZEL_ANAHTAR):\n' + b64u(await crypto.subtle.exportKey('pkcs8', kp.privateKey)));
console.log('\nAÇIK (web/optik-okuma/kurum/lisans.js → TOKEN_KEYS):\n' + b64u(await crypto.subtle.exportKey('raw', kp.publicKey)));
