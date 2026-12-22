// Kurum paneli puanlama düzeltmelerinin testi (Node): iptal edilen sorunun kitapçıklara taşınması ve MEB/ÖSYM
// usulü ölçekleme, yanlış kitapçık kodlaması şüphesi, kazanımın geçerli soru sayısı. Çalıştırma: node tests/optik-analiz.node.mjs
import { evaluate, iptalOf, effKey, kitapcikSupheli, outcomeAnalysis, feldtCI, testStats, itemAnalysis, binomUst, ayniEslesmemis } from '../web/optik-okuma/kurum/analiz.js';
import { cpUpper } from '../web/optik-okuma/dogruluk/hesap.js';
import { scoreOf } from '../web/optik-okuma/kurum/sablon.js';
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
// Y5: kitapçığı Düzelt ile onaylanmış kâğıtta şüphe gösterilmez
const e4=evaluate({...ex,iptal:{}},{...rWrong,kitapcikOnay:true},null);
ok(!e4.kitapcikUyari, 'onaylı kitapçıkta şüphe kapalı');
// Y8: anahtarda boş bırakılmış (' ') soru ölçeklemede geçerli sayılmaz
const keyBos='ABCDABCDA ';
const e5=evaluate({booklet:false,keyA:keyBos,penalty:4,iptal:{},iptalKural:'olcekle',sections:[{name:'T',from:1,to:10,code:'tr'}]},{answers:keyBos},null);
ok(Math.abs(e5.secs[0].netPuan-10)<1e-9, `anahtarı boş soru iptal gibi ölçeklenir: puana esas ${e5.secs[0].netPuan}`);
// W1: kısa anahtarda son soru işaretli olsa da (A) anahtarsız soru A sayılmaz: 9 doğru, 0 yanlış, puana esas 10
const e6=evaluate({booklet:false,keyA:'ABCDABCDA',penalty:4,iptal:{},iptalKural:'olcekle',sections:[{name:'T',from:1,to:10,code:'tr'}]},{answers:'ABCDABCDAA'},null);
ok(e6.D===9 && e6.Y===0 && Math.abs(e6.secs[0].netPuan-10)<1e-9, `kısa anahtar: D ${e6.D}, Y ${e6.Y}, puana esas ${e6.secs[0].netPuan}`);
const e7=evaluate({booklet:false,keyA:'ABCDABCDA',penalty:4,iptal:{},iptalKural:'olcekle',sections:[{name:'T',from:1,to:10,code:'tr'}]},{answers:'ABCDABCDAB'},null);
ok(e7.D===9 && e7.Y===0, `kısa anahtar, son soru B: D ${e7.D}, Y ${e7.Y} (anahtarsız soru yanlış da sayılmaz)`);
// Z3: anahtar hatası binom testi: 20 kâğıtta 15 aynı yanlış şık, 2 anahtar → işaretlenir; 12 kâğıtta 4'e 3 → işaretlenmez
ok(binomUst(15,17)<0.01 && binomUst(4,7)>0.01, `binom: 15/17 p=${binomUst(15,17).toExponential(1)}, 4/7 p=${binomUst(4,7).toFixed(2)}`);
// Feldt güven aralığı: alfa=0,80, N=100, K=40 için bilinen değer yaklaşık [0,74; 0,85]
const ci=feldtCI(0.8,100,40);
ok(ci[0]>0.72&&ci[0]<0.76&&ci[1]>0.83&&ci[1]<0.87, `Feldt %95 GA: ${ci.map(v=>v.toFixed(3)).join('–')}`);
// Clopper–Pearson: 0/600 için %95 üst sınır ≈ 0,0061 (3/n kuralı 0,005'e yakın); 0/300 için ≈ 0,0122
ok(Math.abs(cpUpper(0,600)-0.00613)<0.0003 && Math.abs(cpUpper(0,300)-0.01222)<0.0005, `CP üst: 0/600 ${cpUpper(0,600).toFixed(5)}, 0/300 ${cpUpper(0,300).toFixed(5)}`);
// KPSS ve ALES puanı verilmez (yalnızca net)
ok(scoreOf('kpss',{gy:30,gk:30},{x:1})===null && scoreOf('ales-say',{say:30},{x:1})===null && scoreOf('dgs-ea',{say:30},{x:1})===null, 'KPSS, ALES ve DGS puanı gizli');
// çeldirici analizi ve ders başına KR-20
const L='ABCDE'; let sd=7; const R=()=>{sd=(sd*16807)%2147483647; return sd/2147483647;};
const key40=Array.from({length:40},(_,i)=>L[i%5]).join('');
const ex40={n:40,booklet:false,keyA:key40,choices:5,penalty:4,iptal:{},sections:[{name:'Türkçe',from:1,to:20,code:'tr'},{name:'Mat',from:21,to:40,code:'mat'}]};
const rows=Array.from({length:60},(_,s)=>{const ab=0.3+R()*0.6; const answers=Array.from(key40,(k,i)=>R()<ab?k:(i%5===0?'A':L[(L.indexOf(k)+1+Math.floor(R()*3))%5])).join(''); const x={no:String(s),answers}; x.ev=evaluate(ex40,x,null); return x;});
const ts=testStats(ex40,rows), ia=itemAnalysis(ex40,rows);
ok(ts.dersler.length===2 && ts.dersler.every(d=>d.kr20!=null) && ts.ga && ts.fark>0, `ders başına KR-20: ${ts.dersler.map(d=>d.ad+' '+d.kr20.toFixed(2)).join(', ')}; fark eşiği ${ts.fark.toFixed(1)}`);
const it0=ia.find(x=>x.q===1)||ia[1];
ok(it0 && it0.celdirici && Object.keys(it0.celdirici).length===4, 'her yanlış şık için çeldirici satırı: '+JSON.stringify(Object.fromEntries(Object.entries(it0.celdirici).map(([k,v])=>[k,v.oran.toFixed(2)]))));
// sıra değişmezliği: kâğıtların okunma sırası madde analizini ve KR-20'yi değiştirmez (madde 21)
const ters=[...rows].reverse(), ia2=itemAnalysis(ex40,ters), ts2=testStats(ex40,ters);
ok(ia.every((x,i)=>x.q===ia2[i].q && x.ayirt===ia2[i].ayirt && Math.abs((x.rpb??0)-(ia2[i].rpb??0))<1e-9) && Math.abs(ts.kr20-ts2.kr20)<1e-9, 'okuma sırası madde analizini değiştirmez');
// küçük örneklem: 12 kâğıtta da güven aralığı geniş çıkar (yorum yapılmaması gerektiğini gösterir)
const ts12=testStats(ex40,rows.slice(0,12));
ok(ts12.ga && ts12.ga[1]-ts12.ga[0]>0.2, `12 kâğıtta Feldt aralığı geniş: ${ts12.ga.map(v=>v.toFixed(2)).join('–')}`);
// W2: numarasız kâğıt birleştirme kuralı
{
  const L='ABCDE'; let sd=11; const R=()=>{sd=(sd*16807)%2147483647; return sd/2147483647;};
  const key=Array.from({length:40},(_,i)=>L[i%5]).join('');
  const ogr=(oran)=>Array.from(key,(k)=>R()<oran?k:L[(L.indexOf(k)+1)%5]).join('');
  const a=ogr(0.95), b=ogr(0.95), a2=a.slice(0,39)+(a[39]==='A'?'B':'A'); // a2: aynı kâğıt, bir işaret farklı okunmuş (%97,5)
  const kayit='?1??5#mxwp1';
  ok(ayniEslesmemis(kayit,a,'1??5',a), 'aynı kâğıt, aynı kısmi numara: olası tekrar diye işaretlenir');
  ok(!ayniEslesmemis(kayit,a,'1??5',b), `iki farklı başarılı öğrenci (benzerlik ${(()=>{let e=0;for(let i=0;i<40;i++)if(a[i]===b[i])e++;return e;})()}/40): işaretlenmez`);
  ok(!ayniEslesmemis(kayit,a,'2??5',a), 'okunan hane farklı: işaretlenmez');
  ok(!ayniEslesmemis(kayit,a,'',a) && !ayniEslesmemis('?#x1',a,'',a), 'hiç rakam okunamadı: işaretlenmez');
  ok(!ayniEslesmemis(kayit,' '.repeat(40),'1??5',' '.repeat(40)), 'iki boş kâğıt: işaretlenmez');
  ok(!ayniEslesmemis(kayit,a,'1??5',a2), 'aynı kâğıtta tek işaret farkı (%97,5): işaretlenmez');
  // içerik benzerliği farklı öğrencileri ayıramaz: %95 başarılı 200 çiftte bazıları birebir aynı kâğıt (ör. ikisi de tam
  // puan). Bu yüzden panel numarasız kâğıtları hiç birleştirmez, yalnızca "olası tekrar" diye işaretler.
  let bir=0; for(let t2=0;t2<200;t2++){ if(ayniEslesmemis(kayit,ogr(0.95),'1??5',ogr(0.95))) bir++; }
  console.log(`bilgi: 200 farklı öğrenci çiftinden ${bir} tanesi aynı görünüyor (birleştirme yapılmamasının gerekçesi)`);
}
// saha testi karşılaştırması: elle sayım tablosu ile panel CSV'si
{
  const { csvSatirlari, tabloOku, sahaKarsilastir } = await import('../web/optik-okuma/dogruluk/hesap.js');
  const dogruCsv = '\uFEFFNo;Kitapçık;Cevaplar\n101;A;ABCDE\n102;B;AB.D*\n103;A;A?CDE\n104;A;ABCDE\n';
  const panelCsv = 'Sıra;Şube Sırası;No;Ad Soyad;Sınıf;Kitapçık;Doğru;Cevaplar\n1;1;101;X;9-A;A;5;ABCDE\n2;2;102;Y;9-A;B;3;"AB D*"\n3;3;103;Z;9-A;A;4;AECDE\n4;4;104;W;9-A;A;4;ABCDA\n5;5;numara okunamadı;;;A;5;ABCDE\n';
  const d=tabloOku(csvSatirlari(dogruCsv)), o=tabloOku(csvSatirlari(panelCsv));
  const S=sahaKarsilastir(d.satirlar,o.satirlar);
  ok(!d.hata && !o.hata && S.kagit===4 && S.hataliKagit===1 && S.baskaSik===1 && S.belirsiz===1 && S.numarasiz===1, `saha karşılaştırması: ${S.kagit} kâğıt, ${S.hataliKagit} hatalı, başka şık ${S.baskaSik}, belirsiz ${S.belirsiz}, numarasız ${S.numarasiz}`);
}
{
  const { sahaKarsilastir } = await import('../web/optik-okuma/dogruluk/hesap.js');
  const S2=sahaKarsilastir([{no:'1',kitapcik:'',cevaplar:'ABC'},{no:'1',kitapcik:'',cevaplar:'ABC'},{no:'2',kitapcik:'',cevaplar:'ABC'}],[{no:'1',kitapcik:'',cevaplar:'ABCD'},{no:'9',kitapcik:'',cevaplar:'ABC'}]);
  ok(S2.tekrarNo===1 && S2.uzunlukFarki===1 && S2.hataliKagit===1 && S2.okunmayan.length===1 && S2.fazla.length===1 && S2.eslesmeEksik>0, `saha: tekrar no ${S2.tekrarNo}, uzunluk farkı ${S2.uzunlukFarki} (son soruda hayalet işaret hata), eşleşme eksik ${S2.eslesmeEksik}`);
}
// "birden çok doğru": A için yazılan şıklar, panelde hazırlanan kitapçıkta sorunun ve şıkların oradaki yerine taşınır
{
  const { altOf } = await import('../web/optik-okuma/kurum/analiz.js');
  const c=[1,0,2,3,4], B={q:qB,c:qB.map(()=>c)}, kB=qB.map(q=>'ABCDE'[c.indexOf('ABCDE'.indexOf(keyA[q]))]).join('');
  const x={booklet:true,books:2,keyA,keyB:kB,sira:{B},penalty:4,sections:[],alt:{A:{1:'AC'}}};
  ok(altOf(x,'B')[10]==='BC', `A 1. soru A/C, B 10. soruda ${altOf(x,'B')[10]}`);
  ok(evaluate(x,{booklet:'B',answers:kB.slice(0,9)+'C'},null).D===10 && evaluate(x,{booklet:'B',answers:kB.slice(0,9)+'D'},null).D===9, 'B kâğıdında kabul edilen ikinci cevap doğru, diğerleri yanlış');
  ok(altOf({...x,sira:undefined},'B')===undefined, 'kitapçık sırası bilinmiyorsa A satırı öteki kitapçığa uygulanmaz');
}
