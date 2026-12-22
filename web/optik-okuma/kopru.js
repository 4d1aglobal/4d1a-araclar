// 4D1A Tarama Köprüsü (Windows) istemcisi. Köprü bilgisayarda yerel adreste (127.0.0.1) çalışır,
// tarayıcı cihazını sürer ve taranan sayfaları yalnızca bu sayfaya verir; hiçbir şey internete gitmez.
// İlk bağlantıda köprü kullanıcıya "bu sayfa tarayıcıyı kullanabilsin mi?" diye sorar; onaylanırsa verdiği
// anahtar bu tarayıcıda saklanır ve sonraki isteklerde gönderilir.
export const BRIDGE = 'http://127.0.0.1:47115';
const KEY = 'optik-kopru-anahtar';

function key() { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } }

async function call(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  const k = key(); if (k) headers['X-Kopru-Anahtar'] = k;
  const r = await fetch(BRIDGE + path, { ...opts, headers, cache: 'no-store' });
  if (!r.ok) { let m = ''; try { m = (await r.json()).hata; } catch { /* boş */ } throw new Error(m || `Köprü hata verdi (${r.status}).`); }
  return r;
}
/** Köprü çalışıyor mu? Döner: { surum, eslesik, cihazlar:[{id, ad, yol}] } ya da null. */
export async function bridgeStatus() {
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 10000); // köprü yoksa bağlantı hemen reddedilir; süre, tarayıcı listesini yavaş veren sürücüler içindir
    const r = await call('/durum', { signal: ctl.signal }); clearTimeout(t);
    return await r.json();
  } catch { return null; }
}
/** Köprüden eşleştirme ister; kullanıcı köprünün penceresinde onaylarsa anahtarı saklar. */
export async function bridgePair() {
  const r = await call('/eslestir', { method: 'POST', body: '{}' });
  const { anahtar } = await r.json();
  try { localStorage.setItem(KEY, anahtar); } catch { /* özel pencere: yalnızca bu oturum */ }
  return true;
}
/** Cihazın desteklediği ayarlar: { besleyici, cift, bos }. */
export async function bridgeCaps(cihaz) {
  return (await call('/yetenek', { method: 'POST', body: JSON.stringify({ cihaz }) })).json();
}
/**
 * Besleyicideki bütün kâğıtları tarar. onPage(blob, sıra) her sayfa geldiğinde çağrılır.
 * o: { cihaz, dpi (150–300), renk: 'gri'|'renkli', cift: çift yüz, bos: boş sayfaları at }
 */
export async function bridgeScan(o, onPage, onState) {
  const r = await call('/tara', { method: 'POST', body: JSON.stringify(o) });
  const { is } = await r.json();
  let got = 0;
  try {
    for (;;) {
      const st = await (await call(`/is/${is}`)).json();
      while (got < st.sayfa) {
        const img = await call(`/is/${is}/${got + 1}`, { headers: { Accept: 'image/jpeg' } });
        got++; await onPage(await img.blob(), got);
      }
      if (onState) onState(st);
      // köprü, bir bölümü alınmış taramayı 'bitti' ve hata açıklamasıyla bildirir: eksik deste tamamlandı sanılmasın
      if (st.durum === 'bitti' && st.hata) throw new Error(`${st.hata} Bu sayfaya kadar alınan ${got} sayfa okundu; kalan kâğıtları yeniden tarayın.`);
      if (st.durum === 'bitti') return got;
      if (st.durum === 'hata') throw new Error(st.hata || 'Tarama yarıda kaldı.');
      await new Promise((res) => setTimeout(res, 400));
    }
  } finally {
    // sayfalar alındı: köprünün belleğinden silinsin (KVKK)
    call(`/is/${is}`, { method: 'DELETE' }).catch(() => {});
  }
}
