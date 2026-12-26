// Okuma sekmesinin listesi: binlerce kâğıtta yalnızca değişen satırlar yeniden çizilir.

/**
 * Tablo gövdesini kayıtlarla eşitler. anahtar(kayıt, sıra): satırda görünen her şeyi içeren metin; değişmediyse satır aynen kalır.
 * satir(kayıt, sıra): yeni <tr>. Döner: { ciz(kayıtlar), unut(kayıt), temizle() }.
 */
export function satirListesi(tb, anahtar, satir) {
  let son = new Map();
  return {
    ciz(kayitlar) {
      const yeni = new Map(); let yer = tb.firstChild;
      kayitlar.forEach((s, i) => {
        const k = anahtar(s, i), eski = son.get(s), x = eski && eski.k === k ? eski : { k, tr: satir(s, i) };
        yeni.set(s, x);
        if (x.tr === yer) yer = yer.nextSibling;
        else { tb.insertBefore(x.tr, yer); if (eski && eski !== x) { if (eski.tr === yer) yer = yer.nextSibling; eski.tr.remove(); } }
      });
      while (yer) { const t = yer.nextSibling; yer.remove(); yer = t; }
      son = yeni;
    },
    unut(s) { const x = son.get(s); if (x) x.k = null; },
    temizle() { son = new Map(); tb.textContent = ''; },
  };
}

/** Sık çağrılan çizimi seyrekleştirir: son çizimin süresine göre bekler, böylece büyük listede okuma yavaşlamaz. */
export function seyrekCiz(ciz, enAz = 400) {
  let t = 0;
  const yap = () => { t = 0; ciz(); };
  let sure = 0;
  return {
    iste() { if (!t) t = setTimeout(() => { const a = performance.now(); yap(); sure = performance.now() - a; }, Math.max(enAz, sure * 10)); },
    iptal() { clearTimeout(t); t = 0; },
  };
}

/** Uzun seçim listesi: az sayıda satırda hemen, çok satırda kullanıcı listeyi açarken doldurulur (binlerce × binlerce seçenek belleği doldurmasın). */
export function gecDoldur(sel, doldur, hemen) {
  if (hemen) { doldur(); return; }
  const bir = () => { for (const o of ['pointerdown', 'focus', 'touchstart']) sel.removeEventListener(o, bir); doldur(); };
  for (const o of ['pointerdown', 'focus', 'touchstart']) sel.addEventListener(o, bir, { passive: true });
}
