// Hub sayfası: arama kutusu ve kategori sekmeleri — tamamen istemci tarafı.
const search = document.getElementById('ba-search');
const cards = Array.from(document.querySelectorAll('.ba-card'));
const tabs = Array.from(document.querySelectorAll('.ba-tabs a'));
const sections = Array.from(document.querySelectorAll('[data-category]'));

function normalize(s) {
  return s.toLocaleLowerCase('tr').replace(/İ/g, 'i');
}

function applyFilter() {
  const q = normalize(search.value.trim());
  const cat = (location.hash || '#tumu').slice(1);
  tabs.forEach((t) => t.classList.toggle('is-active', t.getAttribute('href') === `#${cat}`));
  let shown = 0;
  cards.forEach((c) => {
    const text = normalize(c.textContent);
    const inCat = cat === 'tumu' || c.closest('[data-category]')?.dataset.category === cat;
    const hit = !q || text.includes(q);
    const visible = inCat && hit;
    c.classList.toggle('is-hidden', !visible);
    if (visible) shown++;
  });
  sections.forEach((s) => {
    const any = s.querySelectorAll('.ba-card:not(.is-hidden)').length > 0;
    s.hidden = !any;
  });
  document.getElementById('ba-empty').hidden = shown > 0;
}

// Bölüm başlığına araç sayısını yaz (katalog görünümü).
sections.forEach((s) => {
  const title = s.querySelector('.ba-section-title');
  if (!title || title.querySelector('.ba-section-n')) return;
  const n = document.createElement('span');
  n.className = 'ba-section-n';
  n.textContent = String(s.querySelectorAll('.ba-card').length);
  n.setAttribute('aria-label', n.textContent + ' kayıt');
  title.append(n);
});

// ?q=… ile gelen arama (site içi arama bağlantıları ve arama motoru SearchAction için).
const q0 = new URLSearchParams(location.search).get('q');
if (q0) search.value = q0;

search.addEventListener('input', applyFilter);
window.addEventListener('hashchange', applyFilter);
applyFilter();

// Hero başlığındaki araç sayısı: rehberler hariç kart sayısından türetilir.
const countEl = document.getElementById('ba-count');
if (countEl) countEl.textContent = String(document.querySelectorAll('[data-category]:not([data-category="rehber"]):not([data-category="bilgi"]) .ba-card').length);
