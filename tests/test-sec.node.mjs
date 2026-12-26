// scripts/test-sec.mjs denetimi:  node --test tests/test-sec.node.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { select } from '../scripts/test-sec.mjs';

const specs = { 'tests/hub.spec.ts': '', 'tests/mobile.spec.ts': "'/zip/'", 'tests/zip.spec.ts': "goto('/zip/')", 'tests/en-zip-files.spec.ts': "goto('/en/zip-files/')",
  'tests/optik-kurum.spec.ts': "goto('/optik-okuma/kurum/')", 'tests/optik-lisans.spec.ts': '', 'tests/optik-bilgi.spec.ts': '' };
const files = (...f) => select(f, specs).files;

test('sayfa yalnız kendi testini ve liste testindeki satırını seçer', () => {
  const s = select(['web/zip/tool.js'], specs);
  assert.deepEqual(s.files, ['tests/zip.spec.ts']);
  assert.match('chromium mobile.spec.ts mobilde yatay kaydırma yok: /zip/', new RegExp(s.grep));
  assert.doesNotMatch('chromium mobile.spec.ts mobilde yatay kaydırma yok: /en/zip/', new RegExp(s.grep));
});
test('iç içe bölüm', () => assert.deepEqual(files('web/en/zip-files/index.html'), ['tests/en-zip-files.spec.ts']));
test('kurum paneli ve okuduğu katsayılar bütün optik testlerini seçer', () => {
  for (const f of ['web/optik-okuma/kurum/panel.js', 'web/lgs-puan-hesapla/parametreler.json']) assert.deepEqual(files(f), ['tests/optik-kurum.spec.ts', 'tests/optik-lisans.spec.ts']);
});
test('ortak dosya, tanınmayan dosya ve çok sayfa tam tur ister', () => {
  for (const f of ['web/assets/css/ba.css', 'web/vendor/x/a.js', 'tests/helpers.ts', 'package-lock.json', 'playwright.config.ts', 'web/oyunlar/oyun.css', 'yeni.dosya']) assert.ok(select([f], specs).full, f);
  assert.ok(select(Array.from({ length: 200 }, (_, i) => `web/s${i}/index.html`), specs).full);
});
test('belge ve masaüstü değişikliği tarayıcı testi istemez', () => assert.deepEqual(select(['docs/PLAN.md', 'desktop/src/a.js', 'README.md'], specs), { files: [], grep: null }));
test('başka sayfanın hesap dosyasını kullanan sayfa da seçilir', () => {
  const sources = { 'web/en/zip-files/tool.js': "import x from '../../zip/logic.js'" };
  assert.deepEqual(select(['web/zip/logic.js'], specs, sources).files, ['tests/en-zip-files.spec.ts', 'tests/zip.spec.ts']);
});
