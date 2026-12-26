// İndirme sayfası: düğmeler surum.json'dan dolar. Dosyası olmayan düğme etkinleşmez.
const IZINLI = 'https://github.com/4d1aglobal/4d1a-araclar/releases/download/';

/** Kullanıcının işletim sistemi: 'windows', 'mac' ya da null (telefon, tablet, diğerleri). */
export function osOf(nav) {
  const p = `${nav.userAgentData?.platform || ''} ${nav.platform || ''} ${nav.userAgent || ''}`;
  if (/android|iphone|ipad|cros/i.test(p) || (/mac/i.test(p) && nav.maxTouchPoints > 1)) return null;
  return /win/i.test(p) ? 'windows' : /mac/i.test(p) ? 'mac' : null;
}

const mb = (n) => `${(n / 1048576).toLocaleString('tr-TR', { maximumFractionDigits: 0 })} MB`;

function fill(info) {
  let count = 0;
  for (const box of document.querySelectorAll('[data-dosya]')) {
    const f = info.dosyalar?.[box.dataset.dosya];
    // Yalnızca kendi sürüm sayfamızdaki, özeti yazılı dosyaya bağlantı verilir.
    if (!f?.url?.startsWith(IZINLI) || !/^[0-9a-f]{64}$/.test(f.sha256 || '')) continue;
    const a = box.querySelector('a');
    a.href = f.url;
    a.removeAttribute('aria-disabled');
    box.querySelector('.in-meta').textContent = `Sürüm ${info.surum} · ${mb(f.boyut)} · SHA-256: ${f.sha256}`;
    count++;
  }
  if (count) document.getElementById('in-surum').textContent = `Sürüm ${info.surum} · ${new Date(info.tarih).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })}`;
  // İmzalı sürümde güvenlik uyarısı bölümü gereksizdir.
  for (const el of document.querySelectorAll('[data-imzasiz]')) el.hidden = !!info.imzali?.[el.dataset.imzasiz];
}

const os = osOf(navigator);
if (os) {
  const card = document.getElementById(`os-${os}`);
  card.classList.add('is-mine');
  card.querySelector('.in-mine').hidden = false;
}
try {
  const r = await fetch('surum.json', { cache: 'no-cache' });
  if (r.ok) fill(await r.json());
} catch { /* surum.json okunamazsa düğmeler "Hazırlanıyor" kalır */ }
