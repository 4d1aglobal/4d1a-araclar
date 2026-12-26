// Lisans yönetim sayfası. HTML, CSS ve JS ayrı adreslerden sunulur; böylece sayfa içi betik CSP ile tamamen kapalıdır.
export const HTML = `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Optik Okuma lisansları</title><link rel="stylesheet" href="/yonetim.css"></head>
<body><header><strong>4D1A</strong> Optik Okuma lisansları <button id="cikis" type="button" hidden>Çıkış</button></header>
<main><p id="mesaj" role="status" aria-live="polite"></p>
<form id="giris" class="kutu dar" hidden><h1 id="giris-baslik">Giriş</h1><p id="giris-acik"></p>
<input type="text" name="username" autocomplete="username" value="4D1A lisans yönetimi" hidden>
<label>Parola<input id="parola" type="password" required></label>
<label id="tekrar-alan" hidden>Parola (tekrar)<input id="tekrar" type="password" autocomplete="new-password"></label>
<button class="ana">Devam</button></form>
<div id="panel" hidden>
<form id="form" class="kutu"><h1 id="form-baslik">Yeni lisans</h1><input type="hidden" id="kod">
<div class="alanlar"><label class="genis">Kurum adı<input id="kurum" required maxlength="120" autocomplete="off"></label>
<label>Paket (yıllık, KDV hariç)<select id="paket"><option value="">Seçin</option><option value="100">100 öğrenci: 3.500 TL</option><option value="250">250 öğrenci: 5.500 TL</option><option value="500">500 öğrenci: 8.500 TL</option><option value="1000">1.000 öğrenci: 11.500 TL</option></select></label>
<label>Öğrenci sayısı<input id="ogrenci" type="number" min="1" max="100000" required></label>
<label>Bilgisayar sayısı<input id="cihaz" type="number" min="1" max="500" value="2" required></label>
<label>Bitiş tarihi<input id="bitis" type="date" required></label>
<label class="genis">Not (yalnız siz görürsünüz)<input id="notu" maxlength="300" autocomplete="off"></label></div>
<div class="dugmeler"><button class="ana" id="kaydet">Lisans kodu oluştur</button><button type="button" id="vazgec" hidden>Vazgeç</button></div></form>
<section id="sonuc" class="kutu yeni" hidden><h2>Lisans hazır</h2><p id="sonuc-kod" class="kod"></p><p>Kuruma bu mesajı gönderin:</p><textarea id="sonuc-mesaj" rows="6" readonly></textarea><div class="dugmeler"><button type="button" class="ana" id="sonuc-kopyala">Mesajı kopyala</button></div></section>
<section class="kutu"><h2>Lisanslar <span id="sayi"></span></h2><label>Ara<input id="ara" type="search" placeholder="Kurum, kod ya da not"></label><ul id="liste"></ul></section>
</div></main><script type="module" src="/yonetim.js"></script></body></html>`;

export const CSS = `*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;background:#f6f8fc;color:#0b1330;font:16px/1.5 system-ui,"Segoe UI",sans-serif}
header{background:#0a1645;color:#fff;padding:14px 20px;display:flex;gap:10px;align-items:center}header button{margin-left:auto}
main{max-width:860px;margin:0 auto;padding:20px 16px 60px}h1,h2{font-size:1.2rem;margin:0 0 12px}h2 span{color:#4a5672;font-weight:400}
.kutu{background:#fff;border:1px solid #d8dfec;border-radius:12px;padding:20px;margin:0 0 18px}.dar{max-width:420px;margin:40px auto}.yeni{border-color:#047857}
label{display:block;font-weight:600;font-size:.9rem;margin:0 0 12px}input,textarea,select{display:block;width:100%;margin-top:4px;padding:10px;font:inherit;font-weight:400;color:inherit;background:#fff;border:1px solid #7d89a3;border-radius:8px}
.alanlar{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:0 14px}.genis{grid-column:1/-1}
button{font:inherit;padding:9px 14px;border:1px solid #7d89a3;border-radius:8px;background:#fff;color:#1e3a8a;cursor:pointer}button.ana{background:#1e3a8a;border-color:#1e3a8a;color:#fff}button:disabled{opacity:.6}
button:focus-visible,input:focus-visible,textarea:focus-visible{outline:3px solid #2563eb;outline-offset:2px}.dugmeler{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
#mesaj:empty{display:none}#mesaj{padding:12px 16px;border-radius:8px;background:#e2e9f8}#mesaj.hata{background:#fde8e8;color:#8a1212}
#liste{list-style:none;margin:0;padding:0}#liste li{border-top:1px solid #d8dfec;padding:14px 0}#liste p{margin:2px 0}.kod{font:600 1.05rem ui-monospace,Consolas,monospace;overflow-wrap:anywhere}.soluk{color:#4a5672;font-size:.92rem}.uyari{color:#8a1212;font-weight:600}`;

export const JS = `const $ = (i) => document.getElementById(i);
const b64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
const mesaj = (t, hata) => { $('mesaj').textContent = t || ''; $('mesaj').className = hata ? 'hata' : ''; if (t) $('mesaj').scrollIntoView({ block: 'nearest' }); };
const tarih = (s) => s.split('-').reverse().join('.');
const gun = (d) => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const birYil = () => { const d = new Date(); d.setFullYear(d.getFullYear() + 1); return gun(d); };
const jeton = new URLSearchParams(location.hash.slice(1)).get('kur');
let tuz = null, liste = [];

async function istek(yol, govde) {
  let r, j = {};
  try { r = await fetch('/yonetim/' + yol, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(govde || {}) }); } catch { throw new Error('Sunucuya bağlanılamadı. İnternet bağlantınızı kontrol edin.'); }
  try { j = await r.json(); } catch { /* gövdesiz yanıt */ }
  if (r.status === 401) girisGoster();
  if (!r.ok) throw new Error(j.hata || 'Sunucu hatası (' + r.status + ').');
  return j;
}
async function dene(dugme, is) { if (dugme) dugme.disabled = true; mesaj(''); try { await is(); } catch (e) { mesaj(e.message, true); } finally { if (dugme) dugme.disabled = false; } }

// Parola bu sayfadan çıkmaz; sunucuya yalnız türetilmiş değer gider.
async function turet(parola, t) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(parola.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  return b64u(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(t), iterations: 600000 }, k, 256));
}
function girisGoster() {
  $('panel').hidden = $('cikis').hidden = true; $('giris').hidden = false; $('tekrar-alan').hidden = !jeton; $('tekrar').required = !!jeton;
  $('giris-baslik').textContent = jeton ? 'Parolanızı belirleyin' : 'Giriş';
  $('giris-acik').textContent = jeton ? 'En az 12 karakter olsun. Tarayıcınız kaydetmeyi önerirse kabul edin; başka bir yere yazmanız gerekmez.' : tuz ? '' : 'Bu sayfa henüz kurulmadı. Kurulum bağlantısını kullanın.';
  $('parola').autocomplete = jeton ? 'new-password' : 'current-password'; $('parola').value = $('tekrar').value = ''; $('parola').focus();
}
$('giris').addEventListener('submit', (e) => { e.preventDefault(); dene(e.submitter, async () => {
  const p = $('parola').value;
  if (jeton) {
    if (p.length < 12) throw new Error('Parola en az 12 karakter olsun.');
    if (p !== $('tekrar').value) throw new Error('İki parola aynı değil.');
    const t = b64u(crypto.getRandomValues(new Uint8Array(24)));
    await istek('kur', { jeton, tuz: t, parola: await turet(p, t) });
    location.replace('/yonetim'); return;
  }
  if (!tuz) throw new Error('Bu sayfa henüz kurulmadı.');
  await istek('giris', { parola: await turet(p, tuz) }); await panelAc();
}); });
$('cikis').addEventListener('click', () => dene($('cikis'), async () => { await istek('cikis'); location.reload(); }));

async function panelAc() { liste = (await istek('liste')).lisanslar; $('giris').hidden = true; $('panel').hidden = $('cikis').hidden = false; formBosalt(); ciz(); }
function formBosalt() { $('form').reset(); $('kod').value = ''; $('bitis').value = birYil(); $('form-baslik').textContent = 'Yeni lisans'; $('kaydet').textContent = 'Lisans kodu oluştur'; $('vazgec').hidden = true; }
$('paket').addEventListener('change', () => { if ($('paket').value) $('ogrenci').value = $('paket').value; });
$('vazgec').addEventListener('click', formBosalt);
const metin = (l) => 'Merhaba,\\n' + l.kurum + ' için Optik Okuma lisans kodunuz:\\n' + l.kod + '\\n\\nProgramı açın, Kurum sekmesindeki "Lisans" bölümüne kodu yazıp "Lisansı aç" düğmesine basın:\\nhttps://araclar.4d1a.com/optik-okuma/kurum/#lisans=' + l.kod + '\\n\\nLisans ' + l.ogrenci + ' öğrenci ve ' + l.cihaz + ' bilgisayar içindir, ' + tarih(l.bitis) + ' tarihine kadar geçerlidir.';
async function kopyala(b, t) { try { await navigator.clipboard.writeText(t); const o = b.textContent; b.textContent = 'Kopyalandı'; setTimeout(() => { b.textContent = o; }, 1500); } catch { mesaj('Kopyalanamadı; metni seçip elle kopyalayın.', true); } }
function sonuc(l) { $('sonuc').hidden = false; $('sonuc-kod').textContent = l.kod; $('sonuc-mesaj').value = metin(l); $('sonuc').scrollIntoView({ block: 'nearest' }); }
$('sonuc-kopyala').addEventListener('click', () => kopyala($('sonuc-kopyala'), $('sonuc-mesaj').value));
$('form').addEventListener('submit', (e) => { e.preventDefault(); dene($('kaydet'), async () => {
  const g = { kod: $('kod').value, kurum: $('kurum').value, ogrenci: Number($('ogrenci').value), cihaz: Number($('cihaz').value), bitis: $('bitis').value, notu: $('notu').value };
  const { lisans: l } = await istek('kaydet', g);
  if (g.kod) { liste = liste.map((x) => (x.kod === l.kod ? l : x)); $('sonuc').hidden = true; mesaj('Değişiklik kaydedildi. Kurumun programına en geç bir hafta içinde, internet varken kendiliğinden ulaşır.'); } else { liste.unshift(l); sonuc(l); }
  formBosalt(); ciz();
}); });

const el = (ad, sinif, t) => { const n = document.createElement(ad); if (sinif) n.className = sinif; n.textContent = t; return n; };
const dugme = (t, is, onay) => { const b = el('button', '', t); b.type = 'button'; b.addEventListener('click', () => {
  if (onay && !b.dataset.emin) { b.dataset.emin = '1'; b.textContent = onay; b.classList.add('uyari'); setTimeout(() => { delete b.dataset.emin; b.textContent = t; b.classList.remove('uyari'); }, 5000); return; }
  is(b); }); return b; };
function ciz() {
  const q = $('ara').value.toLocaleLowerCase('tr'), bugun = gun(new Date()), yakin = gun(new Date(Date.now() + 30 * 864e5));
  $('sayi').textContent = '(' + liste.length + ')';
  const s = liste.filter((l) => [l.kurum, l.kod, l.notu, l.no].join(' ').toLocaleLowerCase('tr').includes(q)).map((l) => {
    const li = document.createElement('li'), d = document.createElement('div'); d.className = 'dugmeler';
    li.append(el('strong', '', l.kurum), el('p', 'kod', l.kod), el('p', 'soluk', l.ogrenci + ' öğrenci · ' + l.kullanilan + '/' + l.cihaz + ' bilgisayar · bitiş ' + tarih(l.bitis) + (l.notu ? ' · ' + l.notu : '')));
    if (l.iptal) li.append(el('p', 'uyari', 'İptal edildi')); else if (l.bitis < bugun) li.append(el('p', 'uyari', 'Süresi doldu')); else if (l.bitis <= yakin) li.append(el('p', 'uyari', 'Süresi bir ay içinde doluyor'));
    d.append(dugme('Mesajı kopyala', (b) => kopyala(b, metin(l))),
      dugme('Düzenle / uzat', () => { for (const k of ['kod', 'kurum', 'ogrenci', 'cihaz', 'bitis', 'notu']) $(k).value = l[k]; $('form-baslik').textContent = 'Lisansı düzenle'; $('kaydet').textContent = 'Kaydet'; $('vazgec').hidden = false; $('form').scrollIntoView(); $('kurum').focus({ preventScroll: true }); }));
    if (l.kullanilan) d.append(dugme('Bilgisayarları sıfırla', (b) => dene(b, async () => { await istek('bosalt', { kod: l.kod }); l.kullanilan = 0; ciz(); mesaj(l.kurum + ': bilgisayar kayıtları sıfırlandı.'); }), 'Sıfırlansın mı? Evet'));
    d.append(l.iptal ? dugme('İptali kaldır', (b) => dene(b, () => iptal(l, false))) : dugme('İptal et', (b) => dene(b, () => iptal(l, true)), 'İptal edilsin mi? Evet'));
    li.append(d); return li;
  });
  $('liste').replaceChildren(...(s.length ? s : [el('li', 'soluk', liste.length ? 'Aramaya uyan lisans yok.' : 'Henüz lisans verilmedi.')]));
}
async function iptal(l, v) { await istek('iptal', { kod: l.kod, iptal: v }); l.iptal = v; ciz(); }
$('ara').addEventListener('input', ciz);
window.addEventListener('hashchange', () => location.reload());
dene(null, async () => { const d = await istek('durum'); tuz = d.tuz; if (d.giris && !jeton) await panelAc(); else girisGoster(); });
`;
