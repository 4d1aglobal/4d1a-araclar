// Ortak yanlış incelemesinin yanlış alarm simülasyonu (Node): kopyasız 200 sınıfta alarm veren sınıf oranı %5 hedefinin altında kalmalı.
// Çalıştırma: node tests/optik-kopya-alarm.node.mjs
import * as K from '../web/optik-okuma/kurum/kopya.js';
import * as A from '../web/optik-okuma/kurum/analiz.js';
// mulberry32: düşük bitleri kusurlu doğrusal eşlik üreteci yerine (alt bitleri periyodik olduğundan sahte korelasyon üretiyordu)
const mulberry32 = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function makeData() {
  const R = mulberry32(12345);
  const L = 'ABCDE', key = Array.from({ length: 40 }, (_, i) => L[(i * 7 + 3) % 5]).join('');
  const sheets = {};
  for (let st = 1; st <= 30; st++) { const a0 = 0.35 + R() * 0.5, ability = st === 7 ? 0.3 : a0;
    sheets[String(100 + st)] = Array.from(key, (k) => { const r = R(); if (r < ability) return k; if (r < ability + 0.12) return ' '; let w; do { w = L[Math.floor(R() * 5)]; } while (w === k); return w; }).join(''); }
  const src = sheets['107']; sheets['118'] = Array.from(src, (c, i) => (i % 9 === 4 ? key[i] : c)).join('');
  return { key, sheets };
}
const { key, sheets } = makeData(); const ex = { n: 40, choices: 5, keyA: key, penalty: 4, sections: [] };
const rows = Object.entries(sheets).map(([no, answers]) => { const x = { no, answers }; x.ev = A.evaluate(ex, x, null); return x; });
const res = K.commonWrong(ex, rows, {}); console.log(res.pairs.map(p=>[p.a,p.b,p.seviye,p.ortak,p.beklenen.toFixed(1),p.p.toExponential(1)]));
const plan = { salonlar: [{ ad: 'S1' }, { ad: 'S2' }], atama: { 107: [0, 3, 'A'], 118: [0, 4, 'B'] } };
console.log(K.commonWrong(ex, rows, { plan, sameHall: true }).pairs.map(p=>[p.a,p.b,p.ayniSalon,p.mesafe]));
// yanlış alarm simülasyonu: kopyasız 200 sınıf × 40 öğrenci
let alarm=0; for (let t=0;t<200;t++){ const R=mulberry32(1000+t*77); const L='ABCDE';
 const rws=[]; for(let st=0;st<40;st++){const ab=0.3+R()*0.6; const ans=Array.from(key,(k,i)=>{const r=R(); if(r<ab)return k; if(r<ab+0.1)return ' '; const pop=L[(i*3+1)%5]===k?L[(i*3+2)%5]:L[(i*3+1)%5]; return R()<0.5?pop:(()=>{let w;do{w=L[Math.floor(R()*5)];}while(w===k);return w;})();}).join(''); const x={no:String(st),answers:ans}; x.ev=A.evaluate(ex,x,null); rws.push(x);}
 if (K.commonWrong(ex,rws,{}).pairs.length) alarm++; }
console.log('kopyasız 200 sınıfta alarm veren sınıf:', alarm);
if (alarm > 10) { console.log('KALDI: yanlış alarm oranı %5 üstünde'); process.exit(1); } else console.log('GEÇTİ');
