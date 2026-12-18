// 4D1A Tarama Köprüsü (Windows) istemcisi. Köprü bilgisayarda yerel adreste (127.0.0.1) çalışır,
// tarayıcı cihazını sürer ve taranan sayfaları yalnızca bu sayfaya verir; hiçbir şey internete gitmez.
export const BRIDGE = 'http://127.0.0.1:47115';

async function call(path, opts = {}) {
  const r = await fetch(BRIDGE + path, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) }, cache: 'no-store' });
  if (!r.ok) { let m = ''; try { m = (await r.json()).hata; } catch { /* boş */ } throw new Error(m || `Köprü hata verdi (${r.status}).`); }
  return r;
}
/** Köprü çalışıyor mu? Döner: { surum, cihazlar:[{id, ad}] } ya da null. */
export async function bridgeStatus() {
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 1500);
    const r = await call('/durum', { signal: ctl.signal }); clearTimeout(t);
    return await r.json();
  } catch { return null; }
}
/**
 * Besleyicideki bütün kâğıtları tarar. onPage(blob, sıra) her sayfa geldiğinde çağrılır.
 * o: { cihaz, dpi (150–300), renk: 'gri'|'renkli', cift: çift yüz }
 */
export async function bridgeScan(o, onPage, onState) {
  const r = await call('/tara', { method: 'POST', body: JSON.stringify(o) });
  const { is } = await r.json();
  let got = 0;
  for (;;) {
    const st = await (await call(`/is/${is}`)).json();
    while (got < st.sayfa) {
      const img = await call(`/is/${is}/${got + 1}`, { headers: { Accept: 'image/jpeg' } });
      got++; await onPage(await img.blob(), got);
    }
    if (onState) onState(st);
    if (st.durum === 'bitti') return got;
    if (st.durum === 'hata') throw new Error(st.hata || 'Tarama yarıda kaldı.');
    await new Promise((res) => setTimeout(res, 400));
  }
}
