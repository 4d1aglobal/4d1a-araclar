// Okuma sekmesinin listesi binlerce kâğıtta da hızlı kalsın diye yardımcılar.

/** Sık çağrılan çizimi seyrekleştirir: son çizimin süresine göre bekler, böylece büyük listede okuma yavaşlamaz. */
export function seyrekCiz(ciz, enAz = 400) {
  let t = 0, sure = 0;
  const yap = () => { const a = performance.now(); t = 0; ciz(); sure = performance.now() - a; };
  return {
    iste() { if (!t) t = setTimeout(yap, Math.max(enAz, sure * 10)); },
    iptal() { clearTimeout(t); t = 0; },
  };
}

/** Uzun seçim listesi: az sayıda satırda hemen, çok satırda kullanıcı listeyi açarken doldurulur (binlerce × binlerce seçenek belleği doldurmasın). */
export function gecDoldur(sel, doldur, hemen) {
  if (hemen) { doldur(); return; }
  const bir = () => { for (const o of ['pointerdown', 'focus', 'touchstart']) sel.removeEventListener(o, bir); doldur(); };
  for (const o of ['pointerdown', 'focus', 'touchstart']) sel.addEventListener(o, bir, { passive: true });
}
