// Öğretmen raporu (ders × şube × soru × kazanım) ve veli görüşmesi sayfası için hesaplar.
// Saf hesap; DOM'a ve ağa dokunmaz.
import { LET } from '../logic.js';
import { rowsInA, effKey, tekil } from './analiz.js';

const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const coll = new Intl.Collator('tr', { numeric: true });

/**
 * Bir sınavın ders ders öğretmen raporu. rows: değerlendirilmiş sonuçlar (ev, sinif).
 * Döner: [{ ad, from, to, q, subeler:[{ sinif, n, net, oran }], sorular:[{ no, key, kurum, sube:{sinif:oran}, celdirici, celdiriciOran, bos, iptal }],
 *          kazanimlar:[{ kod, sorular, kurum, sube }] }]
 * Şube oranları ders ve soru başına doğru yüzdesidir (0–1). Çeldirici: en çok işaretlenen yanlış şık.
 */
export function teacherReport(exam, rows) {
  const ok = tekil(rows).filter((x) => x.ev && x.ev.ok);
  const secs = (exam.sections || []).length ? exam.sections : [{ name: 'Toplam', from: 1, to: exam.n }];
  const subeler = [...new Set(ok.map((x) => x.sinif || '—'))].sort(coll.compare);
  const inA = rowsInA(exam, ok), key = effKey(exam, 'A'), codes = exam.kazanim || [];
  const choices = LET.slice(0, exam.choices || 5);
  return secs.map((sec, si) => {
    const q = sec.to - sec.from + 1;
    const netOf = (x) => ((exam.sections || []).length ? x.ev.secs[si].net : x.ev.net);
    // oran, geçerli soru sayısına göredir: iptal edilen sorular başarıyı düşük göstermesin
    const evOf = (x) => ((exam.sections || []).length ? x.ev.secs[si] : x.ev), oranOf = (x) => { const e = evOf(x), c = e.cnt ?? q; return c ? e.net / c : null; };
    const grp = (list) => ({ n: list.length, net: mean(list.map(netOf)), oran: mean(list.map(oranOf).filter((v) => v != null)) });
    const subeRows = subeler.map((c) => ({ sinif: c, ...grp(ok.filter((x) => (x.sinif || '—') === c)) }));
    const sorular = [];
    for (let i = sec.from - 1; i < sec.to; i++) {
      const k = key[i];
      if (!LET.includes(k || '-')) { sorular.push({ no: i + 1, key: '–', iptal: true }); continue; }
      const rate = (list) => (list.length ? list.filter((x) => x.answers[i] === k).length / list.length : null);
      const wrong = {}; let bos = 0;
      inA.forEach((x) => { const a = x.answers[i] || ' '; if (a === ' ') bos++; else if (a !== k && choices.includes(a)) wrong[a] = (wrong[a] || 0) + 1; });
      const top = Object.entries(wrong).sort((a, b) => b[1] - a[1])[0];
      const sube = {}; subeler.forEach((c) => { sube[c] = rate(inA.filter((x) => (x.sinif || '—') === c)); });
      sorular.push({ no: i + 1, key: k, kurum: rate(inA), sube, celdirici: top ? top[0] : '', celdiriciOran: top && inA.length ? top[1] / inA.length : 0, bos: inA.length ? bos / inA.length : 0 });
    }
    const map = new Map();
    for (let i = sec.from - 1; i < sec.to; i++) { const c = String(codes[i] || '').trim(); if (!c || !LET.includes(key[i] || '-')) continue; if (!map.has(c)) map.set(c, []); map.get(c).push(i); }
    const kazanimlar = [...map].map(([kod, qs]) => {
      const rate = (list) => (list.length ? mean(list.map((x) => qs.filter((i) => x.answers[i] === key[i]).length / qs.length)) : null);
      const sube = {}; subeler.forEach((c) => { sube[c] = rate(inA.filter((x) => (x.sinif || '—') === c)); });
      return { kod, sorular: qs.map((i) => i + 1), kurum: rate(inA), sube };
    }).sort((a, b) => (a.kurum ?? 1) - (b.kurum ?? 1));
    return { ad: sec.name, from: sec.from, to: sec.to, q, kurum: grp(ok), subeler: subeRows, sorular, kazanimlar, nA: inA.length };
  });
}

/** Soru numaralarını kısaltır: [8,9,10,14] → "8–10, 14". */
export function ranges(list) {
  const out = [];
  for (const q of [...list].sort((a, b) => a - b)) { const l = out[out.length - 1]; if (l && q === l[1] + 1) l[1] = q; else out.push([q, q]); }
  return out.map(([a, b]) => (a === b ? `${a}` : b === a + 1 ? `${a}, ${b}` : `${a}–${b}`)).join(', ');
}

/** Soru listesinden öğretmenin önce bakacağı sorular: düşük başarı ya da güçlü çeldirici (yanlışların yarıdan fazlası tek şıkta). */
export function flagQuestion(s) {
  if (s.iptal || s.kurum == null) return '';
  if (s.kurum < 0.3) return 'çok düşük';
  if (s.celdiriciOran >= 0.35 && s.celdiriciOran >= s.kurum) return `çeldirici ${s.celdirici}`;
  if (s.bos >= 0.4) return 'çok boş';
  return '';
}

/**
 * Veli görüşmesi için tek sayfa verisi. series: [{ exam, rows }] tarih sırasıyla (rows: ev, sinif). no: öğrenci numarası,
 * sinif: şubesi. Öğrencinin şubesinden kimsenin girmediği sınavlar (başka sınıf düzeyi) sayfaya yazılmaz.
 * Döner: { sinavlar:[{ ad, tarih, net, sira, kurumN, subeSira, subeN, katilim }], dersler:[{ ad, oranlar:[..], son, ort, kurumOrt }],
 *          zayifKazanim:[{ kod, dogru, toplam }], gucluDers, zayifDers, bosEgilim }
 * Ders eşleşmesi ders adına göredir (sınavlar arasında aynı adlı dersler birleşir).
 */
export function parentSheet(no, allSeries, sinif = '') {
  const series = allSeries.filter(({ rows }) => rows.some((x) => x.no === no || (sinif && x.sinif === sinif)) || !rows.some((x) => x.sinif) || !sinif);
  const sinavlar = [], dersMap = new Map(), kaz = new Map();
  let bosSon = 0, bosIlk = 0, bosN = 0;
  series.forEach(({ exam, rows }, ei) => {
    const ok = rows.filter((x) => x.ev && x.ev.ok), me = ok.find((x) => x.no === no);
    sinavlar.push(me ? { ad: exam.ad, tarih: exam.tarih || '', net: me.ev.net, puan: me.ev.puan, sira: me.sira || null, kurumN: me.kurumN || ok.length, subeSira: me.subeSira || null, subeN: me.subeN || null, katilim: true }
      : { ad: exam.ad, tarih: exam.tarih || '', katilim: false, puanlanamadi: rows.some((x) => x.no === no) });
    if (!me) return;
    (exam.sections || []).forEach((sec, si) => {
      const oran = (x) => { const e = x.ev.secs[si], c = e.cnt ?? sec.to - sec.from + 1; return c ? e.net / c : null; };
      const q = me.ev.secs[si].cnt ?? sec.to - sec.from + 1; if (q < 3) return;
      const name = String(sec.name).trim();
      if (!dersMap.has(name)) dersMap.set(name, { ad: name, oranlar: new Array(series.length).fill(null), kurum: new Array(series.length).fill(null) });
      const d = dersMap.get(name);
      d.oranlar[ei] = oran(me);
      d.kurum[ei] = mean(ok.map(oran).filter((v) => v != null));
    });
    // kazanımlar (A sırasına çevrilmiş cevaplarla)
    const [mine] = rowsInA(exam, [me]), key = effKey(exam, 'A'), codes = exam.kazanim || [];
    if (mine) codes.forEach((c, i) => {
      c = String(c || '').trim(); if (!c || !LET.includes(key[i] || '-')) return;
      if (!kaz.has(c)) kaz.set(c, { kod: c, dogru: 0, toplam: 0 });
      const k = kaz.get(c); k.toplam++; if (mine.answers[i] === key[i]) k.dogru++;
    });
    // sınav stratejisi: son çeyrekte boş bırakma oranı ilk çeyreğe göre
    const ans = me.answers || '', n = exam.n, qn = Math.max(1, Math.floor(n / 4));
    const bosIn = (a, b) => { let c = 0; for (let i = a; i < b; i++) if ((ans[i] || ' ') === ' ') c++; return c / (b - a); };
    bosIlk += bosIn(0, qn); bosSon += bosIn(n - qn, n); bosN++;
  });
  const dersler = [...dersMap.values()].map((d) => {
    const vals = d.oranlar.filter((v) => v != null), kv = d.kurum.filter((v, i) => v != null && d.oranlar[i] != null);
    return { ad: d.ad, oranlar: d.oranlar, son: [...d.oranlar].reverse().find((v) => v != null) ?? null, ort: mean(vals), kurumOrt: mean(kv) };
  });
  const fark = dersler.filter((d) => d.ort != null && d.kurumOrt != null).map((d) => ({ ad: d.ad, f: d.ort - d.kurumOrt }));
  fark.sort((a, b) => b.f - a.f);
  const zayifKazanim = [...kaz.values()].filter((k) => k.toplam >= 2 && k.dogru / k.toplam < 0.5).sort((a, b) => a.dogru / a.toplam - b.dogru / b.toplam || b.toplam - a.toplam);
  return {
    sinavlar, dersler, zayifKazanim,
    gucluDers: fark.length && fark[0].f > 0 ? fark[0].ad : '',
    zayifDers: fark.length && fark[fark.length - 1].f < 0 ? fark[fark.length - 1].ad : '',
    bosEgilim: bosN && bosSon / bosN >= 0.25 && bosSon / bosN > 2 * (bosIlk / bosN) ? { ilk: bosIlk / bosN, son: bosSon / bosN } : null,
  };
}
