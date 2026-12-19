// Salon ve dağıtım sekmesi → Sınav günü kontrol listesi ve salon yoklama tutanakları (PDF). Veri bu bilgisayarda kalır.
import { showError, friendlyError, downloadBlob } from '../../assets/js/ba.js';
import * as DB from './db.js';
import { examChecklist } from './sinavgunu.js';
import { pdfWriter } from './pdfyaz.js';

const $ = (id) => document.getElementById(id);
const fail = (err) => { console.error(err); showError($('kp-error'), friendlyError(err)); };
const TR = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
const fileSafe = (s) => String(s).toLocaleLowerCase('tr-TR').replace(/[çğıöşüâîû]/g, (c) => TR[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sinav';
const coll = new Intl.Collator('tr', { numeric: true });
const MARK = { tamam: '✓', eksik: '!', bilgi: '·' };
// Elle işaretlenecek, programın bilemeyeceği işler (sınav sorumlusu için)
const MANUAL = [
  'Soru kitapçıkları ve cevap kâğıtları salon salon sayılıp zarflandı; zarfın üstüne salon adı ve adet yazıldı.',
  'Her salona gözetmen görevlendirildi; yoklama tutanağı ve yedek cevap kâğıdı zarfa kondu.',
  'Salon kapılarına oturma listeleri asıldı; sıra numaraları masalara yazıldı.',
  'Öğrencilere kurşun kalemle (2B) ve yuvarlağı tam doldurarak işaretleme hatırlatıldı.',
  'Sınav sonunda kâğıtlar salon salon toplandı, sayısı tutanağa yazıldı, zarflar kapatıldı.',
  'Tarama öncesi kâğıtlar düzlendi, zımba ve ataşlar çıkarıldı; yırtık ya da ıslak kâğıt ayrıldı.',
];

async function current() {
  const id = $('sl-exam').value; if (!id) return null;
  const [ex, students, ayar] = await Promise.all([DB.get('sinav', +id), DB.all('ogrenci'), DB.all('ayar')]);
  if (!ex) return null;
  const logs = ayar.filter((x) => String(x.id).startsWith('basim:')).sort((a, b) => String(b.tarih).localeCompare(String(a.tarih)));
  return { ex, students, results: await DB.byExam(ex.id), logs };
}

async function render() {
  const c = await current(), ul = $('sg-list'); ul.textContent = ''; $('sg-tutanak').disabled = !(c && c.ex.salon);
  if (!c) return;
  const items = examChecklist(c.ex, c);
  for (const [evre, title] of [['once', 'Sınavdan önce'], ['sonra', 'Okumadan sonra']]) {
    const li = document.createElement('li'); li.className = 'kp-cl-h'; li.textContent = title; ul.append(li);
    for (const it of items.filter((x) => x.evre === evre)) {
      const r = document.createElement('li'), m = document.createElement('span');
      r.className = `kp-cl kp-cl-${it.durum}`; m.className = 'kp-cl-m'; m.setAttribute('aria-hidden', 'true'); m.textContent = MARK[it.durum];
      const t = document.createElement('span'); t.textContent = it.metin;
      const sr = document.createElement('span'); sr.className = 'visually-hidden'; sr.textContent = it.durum === 'tamam' ? 'Tamam: ' : it.durum === 'eksik' ? 'Eksik: ' : 'Bilgi: ';
      r.append(m, sr, t); ul.append(r);
    }
  }
}
let timer = 0; const later = () => { clearTimeout(timer); timer = setTimeout(() => render().catch(fail), 60); };

async function tutanak() {
  const c = await current(); if (!c || !c.ex.salon) return;
  const { ex, students } = c, plan = ex.salon, byNo = new Map(students.map((s) => [String(s.no), s]));
  const kurum = (await DB.get('ayar', 'kurum')) || {}, kit = !!ex.booklet;
  const w = await pdfWriter(`${ex.ad} salon yoklama tutanakları`);
  const title = `${ex.ad}${ex.tarih ? ' · ' + new Date(ex.tarih).toLocaleDateString('tr-TR') : ''}`;
  // 1. sayfa: sorumlu için kontrol listesi
  w.head = null; w.page();
  w.text(kurum.ad || '', w.M, w.y - 10, { size: 8, color: w.C.mute }); w.y -= 30;
  w.text('Sınav günü kontrol listesi', w.M, w.y, { size: 15, bold: true, color: w.C.acc }); w.y -= 14;
  w.text(title, w.M, w.y, { size: 9.5, color: w.C.mute }); w.y -= 8; w.rule(w.y, w.C.acc, 1);
  const items = examChecklist(ex, c);
  w.h('Panelin denetledikleri', 10.5);
  for (const it of items.filter((x) => x.evre === 'once')) { w.y -= 13; w.text(MARK[it.durum], w.M + 4, w.y, { size: 9.5, bold: true, color: it.durum === 'eksik' ? w.C.red : w.C.ink }); w.text(it.metin, w.M + 18, w.y, { size: 9, max: w.W - 2 * w.M - 20 }); }
  w.h('Elle işaretlenecekler', 10.5);
  for (const m of MANUAL) { w.y -= 15; w.text('☐', w.M + 2, w.y, { size: 11 }); w.text(m, w.M + 18, w.y + 1, { size: 9, max: w.W - 2 * w.M - 20 }); }
  w.h('Salonlar', 10.5);
  const seats = Object.entries(plan.atama || {});
  w.table([{ t: 'Salon', w: 4 }, { t: 'Öğrenci', w: 1.5, align: 'right' }, ...(kit ? [{ t: 'Kitapçık', w: 3 }] : []), { t: 'Gözetmen', w: 4 }],
    plan.salonlar.map((h, hi) => { const mine = seats.filter(([, a]) => a[0] === hi), k = {}; mine.forEach(([, a]) => { if (a[2]) k[a[2]] = (k[a[2]] || 0) + 1; }); return [h.ad, mine.length, ...(kit ? [Object.keys(k).sort().map((L) => `${L}: ${k[L]}`).join('  ')] : []), '']; }), { rh: 20 });
  w.footer();
  // salon başına tutanak
  w.foot = 'Tutanak 4D1A Optik Okuma ile bu bilgisayarda hazırlandı. Girmeyen öğrencinin satırına "girmedi" yazın.';
  plan.salonlar.forEach((h, hi) => {
    const list = seats.filter(([, a]) => a[0] === hi).map(([no, a]) => ({ no, sira: a[1], L: a[2], st: byNo.get(String(no)) || { ad: '', sinif: '' } })).sort((a, b) => a.sira - b.sira || coll.compare(a.no, b.no));
    w.head = () => { w.text(kurum.ad || '', w.M, w.y - 10, { size: 8, color: w.C.mute }); w.text(`${h.ad} · ${title}`, w.W - w.M, w.y - 10, { size: 8, color: w.C.mute, align: 'right' }); w.y -= 18; };
    w.page();
    w.y -= 12; w.text(`${h.ad} yoklama tutanağı`, w.M, w.y, { size: 14, bold: true, color: w.C.acc });
    w.y -= 14; w.text(`${title} · ${list.length} öğrenci${kit ? ' · kitapçıklar sıra numarasına göre dağıtılır' : ''}`, w.M, w.y, { size: 9, color: w.C.mute }); w.y -= 8; w.rule(w.y, w.C.acc, 1); w.y -= 6;
    w.table([{ t: 'Sıra', w: 1, align: 'right' }, { t: 'No', w: 1.6 }, { t: 'Ad soyad', w: 5 }, { t: 'Şube', w: 1.5 }, ...(kit ? [{ t: 'Kitapçık', w: 1.4 }] : []), { t: 'İmza', w: 3.5 }],
      list.map((x) => [x.sira, x.no, x.st.ad || '', x.st.sinif || '', ...(kit ? [x.L || ''] : []), '']), { rh: 21, size: 9 });
    w.need(150);
    const box = [['Salona gelen öğrenci', 'Girmeyen öğrenci'], ['Teslim alınan cevap kâğıdı', 'Teslim alınan soru kitapçığı'], ['Sınava başlama saati', 'Sınav bitiş saati']];
    for (const [a, b] of box) { w.y -= 22; w.text(`${a}: ..............`, w.M, w.y, { size: 9.5 }); w.text(`${b}: ..............`, w.W / 2 + 10, w.y, { size: 9.5 }); }
    w.y -= 26; w.text('Tutanakla ilgili not:', w.M, w.y, { size: 9.5 });
    for (let i = 0; i < 2; i++) { w.y -= 18; w.rule(w.y); }
    w.y -= 40;
    for (const [i, t] of ['1. gözetmen (ad, imza)', '2. gözetmen (ad, imza)'].entries()) { const x = i ? w.W / 2 + 10 : w.M; w.pg.drawRectangle({ x, y: w.y + 12, width: 200, height: 0.5, color: w.C.mute }); w.text(t, x, w.y, { size: 8.5, color: w.C.mute }); }
    w.footer();
  });
  w.footer = () => {};
  downloadBlob(await w.save(), `salon-tutanaklari-${fileSafe(ex.ad)}.pdf`);
  $('kp-status').textContent = `${plan.salonlar.length} salon için yoklama tutanağı ve kontrol listesi indirildi.`;
}

$('sg-tutanak').addEventListener('click', async () => { const b = $('sg-tutanak'); b.disabled = true; try { await tutanak(); } catch (e) { fail(e); } finally { b.disabled = false; } });
$('sl-exam').addEventListener('change', later);
new MutationObserver(later).observe($('sl-rows'), { childList: true });
new MutationObserver(later).observe($('sl-exam'), { childList: true });
window.addEventListener('kp-reload', later);
