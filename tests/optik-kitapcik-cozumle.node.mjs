// Kitapçık çözümleyicisinin Node testi: metin katmanında numarası bozuk soru (madde 28) eşzamanlanır ve bildirilir;
// yalnızca sayıdan oluşan artan şıklar ve "Yalnız I" dizisi karıştırılmaz. Çalıştırma: node tests/optik-kitapcik-cozumle.node.mjs
import { analyze } from '../web/optik-okuma/kurum/kitapcik.js';
const ok = (c, m) => { if (!c) { console.log('KALDI:', m); process.exitCode = 1; } else console.log('geçti:', m); };
function sayfa(sorular, atla = new Set(), sikMetni = () => null) {
  const items = []; let y = 60;
  for (let q = 1; q <= sorular; q++) {
    items.push({ str: atla.has(q) ? 'Aşağıdakilerden hangisi doğrudur?' : `${q}. Aşağıdakilerden hangisi doğrudur?`, x: 40, y, w: 200, size: 10 }); y += 14;
    for (const L of 'ABCDE') { items.push({ str: `${L}) ${sikMetni(q, L) ?? 'seçenek ' + L.toLowerCase()}`, x: 46, y, w: 80, size: 10 }); y += 13; }
    y += 10;
  }
  return [{ w: 595, h: Math.max(842, y + 60), items }];
}
const a1 = analyze(sayfa(8, new Set([4])), 5);
ok(a1.questions.length === 7 && a1.eksik.join() === '4' && a1.questions.map((q) => q.no).join() === '1,2,3,5,6,7,8', `bozuk numara: bulunan ${a1.questions.map((q) => q.no).join(',')}, eksik ${a1.eksik}`);
ok(a1.warnings.some((w) => /bulunamadı/.test(w)), 'eksik soru uyarısı var');
const a0 = analyze(sayfa(8), 5);
ok(a0.questions.length === 8 && !a0.eksik.length, 'bozulmamış kitapçıkta 8 soru, eksik yok');
const sayisal = (q, L) => (q === 2 ? String(10 + 'ABCDE'.indexOf(L) * 5) : q === 3 ? ['Yalnız I', 'Yalnız II', 'I ve II', 'I ve III', 'I, II ve III']['ABCDE'.indexOf(L)] : q === 5 ? String([7, 3, 9, 1, 4]['ABCDE'.indexOf(L)]) : null);
const a2 = analyze(sayfa(6, new Set(), sayisal), 5), by = (n) => a2.questions.find((q) => q.no === n);
ok(by(2).keep && by(2).keepWhy === 'sayı sırası', 'artan sayısal şıklar korunur');
ok(by(3).keep, 'Yalnız I – I, II ve III dizisi korunur');
ok(!by(5).keep && !by(1).keep, 'sırasız sayılar ve düz metin şıklar karıştırılabilir');
