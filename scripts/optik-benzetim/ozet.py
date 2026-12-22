import json,sys,collections as C
rep=json.load(open(sys.argv[1]));ks=json.load(open(sys.argv[2]+'/kosullar.json'))
K={(k['kit'],k['kagit']):k for k in ks};ok=set();tot=C.Counter();g={'kalem':C.defaultdict(C.Counter),'tarayici':C.defaultdict(C.Counter),'tur':C.defaultdict(C.Counter)}
no=C.Counter()
for r in rep['kagitlar']:
    k=K[(r['kit'],r['kagit'])];ok.add((r['kit'],r['kagit']));c=C.Counter(q[1] for q in r['sorular']);tot+=c
    g['kalem'][k['kalem']]+=c;g['tarayici'][k['tarayici']]+=c
    for q in r['sorular']: g['tur'][q[0]][q[1]]+=1
    n=r['no'];s='ok' if n['ok'] else ('?' if '?' in n['okunan'] or not n['okunan'] else 'SESSIZ');no['no '+s]+=1
    b=r['kitapcik'];no['kit '+('ok' if b['ok'] else '?' if b['okunan'] in('?','') else 'SESSIZ')]+=1
    if '-v' in sys.argv: print(k['sira'],k['kalem'],'|',k['tarayici'],'|foto' if k['fotokopi'] else '','|',dict(c),'no',n['beklenen'],n['okunan'],'kit',b['beklenen']+'>'+b['okunan'],r['kalite'])
print('kağıt',len(ok),'/',len(ks),dict(tot),dict(no));print('okunamayan',[(k['sira'],k['kalem'],k['tarayici'],k['fotokopi']) for a,k in K.items() if a not in ok]);
print([ (p['label'],p['why']) for p in rep['sayfalar'] if p['why']][:12])
for a in g:
    print('--',a)
    for x,c in g[a].items(): n=sum(c.values());print(f"{x:24} n={n:5} dogru {c['dogru']/n:.1%} kuyruk {c['kuyruk']/n:.1%} hata {c['hata']} ({c['hata']/n:.2%})")
if '-e' in sys.argv:
  for r in rep['kagitlar']:
    for i,q in enumerate(r['sorular']):
        if q[1]=='hata': k=K[(r['kit'],r['kagit'])];print(k['sira'],k['kalem'],'|',k['tarayici'],'| s',i+1,q,r['koyuluk'][i],r['kalite']['esik'])
