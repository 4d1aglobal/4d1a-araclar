// Fiyat sayfası: öğrenci sayısına uyan basamağı işaretler ve WhatsApp mesajını hazırlar. Hiçbir şey kaydedilmez, gönderilmez.
const WA = 'https://wa.me/905354105721?text=';
const input = document.getElementById('fy-n'), out = document.getElementById('fy-out');
const rows = [...document.querySelectorAll('#fy-rows tr')];

/** Sayıya uyan ilk basamak; data-max boşsa üst sınır yok. */
const tierFor = (n) => rows.find((r) => !r.dataset.max || n <= Number(r.dataset.max));

function draw() {
  const n = /^\d+$/.test(input.value.trim()) ? Number(input.value) : 0;
  const tier = n > 0 ? tierFor(n) : null;
  for (const r of rows) r.classList.toggle('is-mine', r === tier);
  out.textContent = tier ? `Size uyan lisans: ${tier.cells[0].textContent}` : input.value.trim() ? 'Öğrenci sayısını rakamla yazın.' : '';
  const text = `Merhaba, optik okuma programı için lisans almak istiyorum.${n ? ` Öğrenci sayımız: ${n}.` : ''}`;
  for (const a of document.querySelectorAll('[data-wa]')) a.href = WA + encodeURIComponent(text);
}
input.addEventListener('input', draw);
draw();
