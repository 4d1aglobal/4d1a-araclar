// Sınavlar sekmesi: cevap anahtarının soru numaralı önizlemesi. Uzun anahtarda kaymış bir harf, düz metinde gözle
// bulunamaz; burada her harf kendi soru numarasının altında durur ve klavyeyle düzeltilir.

/**
 * box: önizlemenin çizileceği kutu. onChange(key): kullanıcı bir cevabı değiştirince çağrılır.
 * Döner: { render({ key, n, choices, sections, title }) }
 */
export function initKeyGrid(box, onChange) {
  let st = null, cur = 0;
  const cells = () => Array.from(box.querySelectorAll('.kp-key5 button'));
  function focus(i) {
    const b = cells(); i = Math.max(0, Math.min(b.length - 1, i)); if (!b[i]) return;
    b.forEach((x, k) => { x.tabIndex = k === i ? 0 : -1; }); cur = i; box.querySelector('.kp-keybar span').textContent = `${i + 1}. soru:`; b[i].focus();
  }
  function render(next) {
    st = next; const had = box.contains(document.activeElement);
    box.textContent = ''; box.hidden = !st.key; if (!st.key) return;
    const total = Math.max(st.n, st.key.length); cur = Math.min(cur, total - 1);
    const p = document.createElement('p'); p.className = 'kp-muted';
    p.textContent = `${st.title}: soru soru denetleyin. Düzeltmek için bir soruyu seçip klavyeden ya da buradan harfe basın.`; box.append(p);
    const bar = document.createElement('div'); bar.className = 'kp-keybar'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Seçili sorunun cevabı');
    const lb = document.createElement('span'); lb.textContent = `${cur + 1}. soru:`; bar.append(lb);
    for (const L of [...'ABCDE'.slice(0, st.choices), '-']) { const b = document.createElement('button'); b.type = 'button'; b.dataset.set = L; b.tabIndex = -1; b.textContent = L === '-' ? 'Boş' : L; bar.append(b); }
    box.append(bar);
    const cuts = new Map((st.sections || []).filter((s) => s.from >= 1 && s.from <= total).map((s) => [s.from, s.name]));
    if (st.key.length > st.n) cuts.set(st.n + 1, 'Fazla cevaplar');
    let row = null, five = null;
    for (let q = 1; q <= total; q++) {
      if (!row || cuts.has(q)) {
        if (cuts.has(q)) { const h = document.createElement('h4'); h.textContent = cuts.get(q); box.append(h); }
        row = document.createElement('div'); row.className = 'kp-keyrow'; box.append(row); five = null;
      }
      if (!five || five.childElementCount === 5) { five = document.createElement('div'); five.className = 'kp-key5'; row.append(five); }
      const c = st.key[q - 1] || '', b = document.createElement('button'), s = document.createElement('small');
      b.type = 'button'; b.tabIndex = q - 1 === cur ? 0 : -1; s.textContent = q; b.append(s, c || '·');
      const bad = q > st.n || (c && c !== '-' && c.charCodeAt(0) - 65 >= st.choices);
      b.className = bad ? 'is-bad' : !c || c === '-' ? 'is-empty' : '';
      b.setAttribute('aria-label', `${q}. soru: ${!c || c === '-' ? 'boş' : c}${bad ? ', hatalı' : ''}`);
      five.append(b);
    }
    if (had) focus(cur);
  }
  /** Seçili sorunun cevabını yazar ve sıradaki soruya geçer. */
  function put(c) {
    const at = cur, a = Array.from(st.key.padEnd(at + 1, '-')); a[at] = c;
    cur = Math.min(at + 1, Math.max(st.n, a.length) - 1);
    onChange(a.join('')); focus(cur);
  }
  box.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.set) put(b.dataset.set); else focus(cells().indexOf(b)); });
  box.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !e.target.closest('.kp-key5 button')) return;
    const mv = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 5, ArrowUp: -5, Home: -1e3, End: 1e3 }[e.key];
    if (mv) { e.preventDefault(); focus(cur + mv); return; }
    let c = e.key.toUpperCase(); if (e.key === 'Delete' || e.key === 'Backspace') c = '-';
    if (c !== '-' && !(/^[A-E]$/.test(c) && c.charCodeAt(0) - 65 < st.choices)) return;
    e.preventDefault(); put(c);
  });
  return { render };
}
