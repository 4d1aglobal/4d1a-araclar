// Veli bağlantısındaki (# sonrası) sonucu çözer ve gösterir. Veri sunucuya gitmez.
import { decodeReport, scoreLabel, answerRows } from '../kurum/karne.js';

const $ = (id) => document.getElementById(id);
const fmt = (x) => (x == null ? '–' : Number(x).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };

function show() {
  const body = $('kr-body'), err = $('kr-error'); body.textContent = ''; err.textContent = ''; err.classList.remove('is-active');
  const h = location.hash.slice(1);
  let d;
  try { if (!h) throw new Error(); d = decodeReport(h); if (!d || d.v !== 1) throw new Error(); }
  catch { err.textContent = 'Bağlantı eksik ya da bozuk. Kurumun gönderdiği bağlantının tamamını açtığınızdan emin olun.'; err.classList.add('is-active'); body.hidden = true; return; }
  if (d.x && Date.now() > d.x) { err.textContent = 'Bu sonuç bağlantısının süresi doldu. Güncel sonuç için kurumla görüşün.'; err.classList.add('is-active'); body.hidden = true; return; }
  document.title = `${d.o.a} – ${d.s.a}`;
  $('kr-title').textContent = d.k || 'Sınav sonucu';
  body.append(el('p', `${d.s.a}${d.s.t ? ' · ' + new Date(d.s.t).toLocaleDateString('tr-TR') : ''}`, 'kr-muted'));
  body.append(el('h2', d.o.a || '—'));
  body.append(el('p', `Öğrenci no ${d.o.n}${d.o.c ? ' · Sınıf ' + d.o.c : ''}`));
  const tiles = el('div', null, 'kr-tiles');
  const tile = (l, v) => { const t = el('div'); t.append(el('span', l), el('b', String(v))); tiles.append(t); };
  tile('Doğru', d.t.D); tile('Yanlış', d.t.Y); tile('Boş', d.t.B); tile('Net', fmt(d.t.n));
  if (d.t.p != null) tile(scoreLabel(d.s.p).ad, fmt(d.t.p));
  if (Array.isArray(d.y)) { tile('Yazılı puan', d.y[3] ? 'eksik' : fmt(d.y[0])); tile(`Toplam (${d.y[2].toLocaleString('tr-TR')} üzerinden)`, fmt(d.y[1])); }
  if (d.t.sk) tile('Kurum sırası', `${d.t.sk}/${d.t.kN}`);
  if (d.t.ss) tile('Şube sırası', `${d.t.ss}/${d.t.sN}`);
  body.append(tiles);
  if (d.d.length) {
    const wrap = el('div', null, 'kr-wrap'), t = el('table'), hr = t.createTHead().insertRow();
    for (const x of ['Ders', 'D', 'Y', 'B', 'Net', 'Şube', 'Kurum']) { const th = el('th', x); th.scope = 'col'; hr.append(th); }
    const tb = t.createTBody();
    for (const r of d.d) {
      const tr = tb.insertRow();
      tr.append(el('td', r[0]), el('td', r[1]), el('td', r[2]), el('td', r[3]), el('td', fmt(r[4]), r[6] != null && r[4] < r[6] ? 'low' : ''), el('td', fmt(r[5])), el('td', fmt(r[6])));
    }
    const tot = t.createTFoot().insertRow();
    for (const v of ['Toplam', d.t.D, d.t.Y, d.t.B, fmt(d.t.n), fmt(d.t.so), fmt(d.t.ko)]) tot.append(el('td', v));
    wrap.tabIndex = 0; wrap.setAttribute('role', 'region'); wrap.setAttribute('aria-label', 'Ders sonuçları tablosu');
    wrap.append(t); body.append(wrap, el('p', `Şube ve Kurum sütunları ortalama nettir.${d.d.some((r) => r[6] != null && r[4] < r[6]) ? ' Kırmızı net kurum ortalamasının altındadır.' : ''}`, 'kr-muted'));
  }
  if (d.g.length > 1) {
    body.append(el('h3', 'Son denemelerdeki net'));
    const ul = el('ul', null, 'kr-trend'), max = Math.max(...d.g.map((g) => g[2] || 0), 1);
    for (const g of d.g) {
      const li = el('li'), ad = el('span'), bar = el('i'), b = el('b', fmt(g[2]));
      ad.append(el('span', g[0], 'ad')); if (g[1]) ad.append(el('small', new Date(g[1]).toLocaleDateString('tr-TR')));
      bar.style.setProperty('--w', `${Math.max(0, g[2] || 0) / max * 100}%`); bar.setAttribute('aria-hidden', 'true');
      li.append(ad, bar, b); ul.append(li);
    }
    body.append(ul);
  }
  if (d.t.p != null) body.append(el('p', scoreLabel(d.s.p).not, 'kr-muted'));
  if (d.ip) body.append(el('p', 'İptal edilen sorular puana katılmadı, kalan soruların değeri yeniden hesaplandı; tablodaki ders netleri ham nettir.', 'kr-muted'));
  if (d.u) body.append(el('p', `${d.u} soru otomatik okunup kâğıda bakılmadan kabul edildi (doğrulanmadı).`, 'kr-muted'));
  if (d.zx) body.append(el('p', 'Kazanım analizi bu kitapçık için yapılamadı.', 'kr-muted'));
  if (d.z.length) {
    body.append(el('h3', 'Tekrar edilmesi önerilen kazanımlar'));
    const ul = el('ul'); for (const [k, p] of d.z) ul.append(el('li', `${k} · başarı %${p}`)); body.append(ul);
  }
  const [ans, key] = d.c;
  if (key && ans) {
    body.append(el('h3', 'Cevaplar'), el('p', 'Üstte öğrencinin cevabı (· boş, × çift işaret), altta doğru cevap.', 'kr-muted'));
    for (const l of answerRows(d, 1000)) {
      if (l.ad) body.append(el('h4', l.ad));
      const g = el('div', null, 'kr-ans');
      for (let i = l.from - 1; i < l.to; i++) {
        const a = ans[i] || ' ', k = key[i], s = el('span', null, k === '-' ? '' : a === k ? 'ok' : a === ' ' ? '' : 'no');
        s.title = `${i + 1}. soru`;
        s.append(el('small', String(i + 1)), document.createTextNode(a === ' ' ? '·' : a === '*' ? '×' : a), el('small', k === '-' ? 'iptal' : k));
        g.append(s);
      }
      body.append(g);
    }
  }
  body.hidden = false;
}
window.addEventListener('hashchange', show);
show();
