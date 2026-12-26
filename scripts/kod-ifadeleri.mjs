// Depo herkese kapalı: sayfalarda "kodu GitHub'da" ifadesi ve depo bağlantısı kalmamalı.
// Eski altbilgiyi taşıyan bir dal birleşince: node scripts/kod-ifadeleri.mjs  (tekrar çalıştırmak zararsızdır)
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const REPO = 'https://github.com/4d1aglobal/4d1a-araclar';
const RULES = [
  [`<li><a href="${REPO}" rel="noopener">GitHub</a></li>`, ''],
  [`,"sameAs":["${REPO}"]`, ''],
  ["'nın projesi; kodu GitHub'da incelenebilir.", "'nın projesi."],
  ['; the code can be reviewed on GitHub.', '.'],
  [' The code can be reviewed on GitHub.', ''],
  [" ve kodu GitHub'da herkes inceleyebilir", ''],
  [" Kodun tamamı GitHub'da.</li>", '</li>'],
  ["; kodun tamamı GitHub'da.</li>", '.</li>'],
  ["<strong>Şeffaf ve limitsiz.</strong> Kod GitHub'da; filigran", '<strong>Limitsiz.</strong> Filigran'],
];
const LINES = [
  /^\s*<li><strong>Şeffaf kod\.<\/strong>.*GitHub'da.*<\/li>\n/gm,
  /^\s*<li>(Şeffaf kod|Transparent code)<\/li>\n/gm,
  /^\s*<li><strong>Hata ve öneri kaydı:<\/strong>.*github\.com.*<\/li>\n/gm,
];

let changed = 0;
for (const rel of readdirSync('web', { recursive: true })) {
  if (!rel.endsWith('.html') || rel.startsWith('vendor')) continue;
  const path = `web/${rel}`;
  const before = readFileSync(path, 'utf8');
  let s = before;
  for (const [from, to] of RULES) s = s.replaceAll(from, to);
  for (const re of LINES) s = s.replace(re, '');
  if (s !== before) { writeFileSync(path, s); changed++; }
}
console.log(`${changed} sayfa güncellendi.`);
