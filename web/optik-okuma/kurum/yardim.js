// Panel içi yardım: "Yardım" düğmesi (ya da F1) sağda açılan, aranabilir bir kılavuz gösterir. Ekranı kilitlemez;
// adımlar okunurken panelde çalışılabilir. Hiçbir şey kaydetmez ve göndermez. Metinler yardim-metin.js'te.
import { KONULAR, ara } from './yardim-metin.js';

const $ = (id) => document.getElementById(id);
const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
const dugme = (txt, cls) => { const b = el('button', txt, cls); b.type = 'button'; return b; };
/** "**ad**" bölümlerini kalın yazar; metin HTML olarak yorumlanmaz. */
const yaz = (tag, t) => { const e = el(tag); t.split('**').forEach((p, i) => { if (p) e.append(i % 2 ? el('strong', p) : p); }); return e; };

const ac = dugme('Yardım', 'ba-btn yd-ac'); ac.id = 'yardim-ac'; ac.title = 'Kısayol: F1';
ac.setAttribute('aria-expanded', 'false'); ac.setAttribute('aria-controls', 'yardim');
const satir = el('div', null, 'yd-satir'); satir.append(ac); document.querySelector('.kp-tabs').before(satir);

const kutu = el('aside', null, 'yd'); kutu.id = 'yardim'; kutu.hidden = true; kutu.setAttribute('aria-labelledby', 'yardim-baslik');
const ust = el('div', null, 'yd-ust'), baslik = el('h2', 'Yardım', 'yd-baslik'), kapat = dugme('Kapat', 'ba-btn');
baslik.id = 'yardim-baslik'; kapat.id = 'yardim-kapat'; ust.append(baslik, kapat);
const alan = el('div', null, 'ba-field yd-ara'), etiket = el('label', 'Yardımda ara'), giris = el('input');
giris.id = 'yardim-ara'; etiket.htmlFor = giris.id; giris.type = 'search'; giris.autocomplete = 'off'; giris.placeholder = 'ör. karne, numara, tarayıcı'; alan.append(etiket, giris);
const durum = el('p', '', 'visually-hidden'); durum.setAttribute('role', 'status');
const liste = el('div', null, 'yd-liste'); liste.id = 'yardim-liste';
const alt = el('p', 'Aradığınızı bulamadınız mı? ', 'yd-alt');
const baglanti = (t, h) => { const a = el('a', t); a.href = h; a.rel = 'noopener'; if (h.startsWith('https')) a.target = '_blank'; return a; };
alt.append(baglanti('WhatsApp', 'https://wa.me/905354105721'), ' ya da ', baglanti('bilgi@4d1a.com', 'mailto:bilgi@4d1a.com'), ' üzerinden yazın. Öğrenci adı, kâğıt ya da yedek dosyası göndermeyin.');
kutu.append(ust, alan, durum, liste, alt); document.body.append(kutu);

const sekme = () => { const t = document.querySelector('.kp-tabs [aria-selected="true"]'); return t ? t.id.slice(4) : ''; };
const dar = window.matchMedia('(max-width: 720px)');
/** Bir konu: başlığa basınca açılır; "Bu bölüme git" ilgili sekmeyi seçer. */
function konu(k, acik, no) {
  const d = el('details', null, 'yd-konu'); d.dataset.konu = k.id; d.open = acik;
  const s = el('summary'); if (no) s.append(el('span', `${no}.`, 'yd-no'), ' '); s.append(k.baslik); d.append(s);
  if (k.adim) { const ol = el('ol'); for (const a of k.adim) ol.append(yaz('li', a)); d.append(ol); }
  for (const p of k.metin || []) d.append(yaz('p', p));
  if (k.not) { const n = yaz('p', k.not); n.className = 'yd-not'; d.append(n); }
  const t = $(`tab-${k.tab}`);
  if (t) {
    const b = dugme(`${t.firstChild.textContent.trim()} bölümüne git`, 'yd-git');
    b.addEventListener('click', () => { t.click(); if (dar.matches) kapa(false); t.focus(); t.scrollIntoView({ block: 'nearest' }); });
    d.append(b);
  }
  return d;
}
const grup = (ad, dugumler) => { if (dugumler.length) liste.append(el('h3', ad, 'yd-grup'), ...dugumler); };
function ciz() {
  const uygun = KONULAR.filter((k) => !k.varsa || document.querySelector(k.varsa)), bulunan = ara(giris.value);
  liste.textContent = ''; liste.scrollTop = 0;
  if (bulunan) {
    const l = bulunan.filter((k) => uygun.includes(k));
    durum.textContent = l.length ? `${l.length} konu bulundu` : 'Konu bulunamadı';
    if (l.length) grup('Bulunan konular', l.map((k, i) => konu(k, i === 0)));
    else liste.append(el('p', 'Bu aramayla konu bulunamadı. Tek bir sözcük yazmayı deneyin: "karne", "anahtar", "tarama" gibi.', 'yd-yok'));
    return;
  }
  durum.textContent = '';
  const simdi = sekme(), t = $(`tab-${simdi}`), adimlar = uygun.filter((k) => k.grup === 'adim');
  grup(`Şu anki bölüm: ${t ? t.firstChild.textContent.trim() : ''}`, uygun.filter((k) => k.tab === simdi).map((k) => konu(k, false)));
  grup('Adım adım: listeden karneye', adimlar.map((k, i) => konu(k, false, i + 1)));
  grup('Sık karşılaşılan sorunlar', uygun.filter((k) => k.grup === 'sorun').map((k) => konu(k, false)));
}
let donus = null;
function goster() {
  if (kutu.hidden) { donus = document.activeElement; kutu.hidden = false; ac.setAttribute('aria-expanded', 'true'); ciz(); }
  giris.focus(); giris.select();
}
function kapa(odak = true) {
  if (kutu.hidden) return;
  kutu.hidden = true; ac.setAttribute('aria-expanded', 'false');
  if (odak) (donus && donus.isConnected && donus !== document.body ? donus : ac).focus();
}
ac.addEventListener('click', () => (kutu.hidden ? goster() : kapa()));
kapat.addEventListener('click', () => kapa());
giris.addEventListener('input', ciz);
kutu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); kapa(); } });
// açık bir pencere (parola gibi) varken yardım onun arkasında kalır; o sırada kısayol çalışmaz
window.addEventListener('keydown', (e) => { if (e.key === 'F1' && !e.ctrlKey && !e.altKey && !e.metaKey && !document.querySelector('dialog[open]')) { e.preventDefault(); goster(); } });
// sekme değişince "Şu anki bölüm" yenilenir; okunan konu kapanmasın diye yalnızca hiçbir konu açık değilken
for (const t of document.querySelectorAll('.kp-tabs [role=tab]')) t.addEventListener('click', () => { if (!kutu.hidden && !giris.value && !liste.querySelector('details[open]')) ciz(); });
