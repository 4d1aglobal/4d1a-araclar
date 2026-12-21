// Kurum paneli puanlama düzeltmelerinin testi (Node): iptal edilen sorunun kitapçıklara taşınması ve MEB/ÖSYM
// usulü ölçekleme, yanlış kitapçık kodlaması şüphesi, kazanımın geçerli soru sayısı. Çalıştırma: node tests/optik-analiz.node.mjs
import { evaluate, iptalOf, effKey, kitapcikSupheli, outcomeAnalysis } from '../web/optik-okuma/kurum/analiz.js';
const ok=(c,m)=>{ if(!c){console.log('KALDI:',m); process.exitCode=1;} else console.log('geçti:',m); };
// 10 soruluk A/B; B soruların ters sırası, şıklar aynı
const keyA='ABCDABCDAB', qB=[9,8,7,6,5,4,3,2,1,0], keyB=qB.map(q=>keyA[q]).join('');
const ex={ booklet:true, books:2, keyA, keyB, sira:{B:{q:qB,c:qB.map(()=>[0,1,2,3,4])}}, penalty:4, iptal:{A:[2]}, iptalKural:'olcekle',
  sections:[{name:'T',from:1,to:10,code:'tr'}] };
ok(JSON.stringify(iptalOf(ex,'B'))==='[9]', 'A\'daki 2. soru B\'de 9. soru olarak iptal: '+JSON.stringify(iptalOf(ex,'B')));
ok(effKey(ex,'B')[8]==='-', 'B anahtarında 9. soru "-"');
// tam doğru öğrenci: 9 geçerli soru, net 9, puana esas net 10
const rA={booklet:'A', answers:keyA}; const e=evaluate(ex,rA,null);
ok(e.net===9 && Math.abs(e.secs[0].netPuan-10)<1e-9, `ölçekleme: net ${e.net}, puana esas ${e.secs[0].netPuan}`);
// yanlış kitapçık: B kâğıdını A diye kodlamış (cevapları B anahtarına göre doğru)
const rWrong={booklet:'A', answers:keyB};
const e2=evaluate({...ex,iptal:{}},rWrong,null);
ok(e2.kitapcikUyari==='B', `yanlış kitapçık şüphesi: ${e2.kitapcikUyari} (kendi D=${e2.D})`);
const e3=evaluate({...ex,iptal:{}},{booklet:'A',answers:keyA},null);
ok(!e3.kitapcikUyari, 'doğru kodlamada şüphe yok');
// kazanım: geçerli soru sayısı
const o=outcomeAnalysis({...ex, booklet:false, kazanim:['K1','K1','K2','','','','','','','']},[{no:'1',answers:keyA,booklet:'A',ev:{ok:true,net:9}}]);
ok(o.find(x=>x.kod==='K2').gecerli===1 && o.find(x=>x.kod==='K1').gecerli===1, 'kazanım geçerli soru sayısı (iptal düşülür): '+o.map(x=>x.kod+':'+x.gecerli).join(' '));
