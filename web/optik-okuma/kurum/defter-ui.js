// Sonuçlar sekmesi → Yanlış defteri (PDF). Her öğrenciye kendi kitapçığındaki soru numaralarıyla yanlış ve boşları.
// PDF bu bilgisayarda üretilir; hiçbir şey gönderilmez.
import { showError, friendlyError, downloadBlob } from '../../assets/js/ba.js';
import * as DB from './db.js';
import { evaluate } from './analiz.js';
import { wrongBook, correctRates, byOutcome } from './defter.js';
import { pdfWriter } from './pdfyaz.js';

const $ = (id) => document.getElementById(id);
const fail = (err) => { console.error(err); showError($('kp-error'), friendlyError(err)); };
const TR = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
const fileSafe = (s) => String(s).toLocaleLowerCase('tr-TR').replace(/[çğıöşüâîû]/g, (c) => TR[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sinav';
const coll = new Intl.Collator('tr', { numeric: true });
const pc = (v) => (v == null ? '–' : `%${Math.round(v * 100)}`);
const f2 = (v) => Number(v).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
let ack = null;

async function make() {
  const exId = $('rs-exam').value; if (!exId) return;
  const [ex, students, kurum] = await Promise.all([DB.get('sinav', +exId), DB.all('ogrenci'), DB.get('ayar', 'kurum')]);
  if (!ex) return;
  const byNo = new Map(students.map((s) => [String(s.no), s])), sinif = $('rs-sinif').value;
  const rows = (await DB.byExam(ex.id)).map((r) => ({ ...r, ...(byNo.get(String(r.no)) ? { ad: byNo.get(String(r.no)).ad, sinif: byNo.get(String(r.no)).sinif || '' } : { ad: '', sinif: '' }), ev: evaluate(ex, r, null) }));
  const pending = rows.filter((r) => (+r.kontrol || 0) > 0).length;
  if (pending && ack !== ex.id) { ack = ex.id; showError($('kp-error'), `Bu sınavda ${pending} kâğıt kontrol bekliyor. Yanlış bir işaret öğrencinin defterine geçmesin diye önce kontrol kuyruğunu bitirin. Yine de devam etmek için düğmeye bir kez daha basın.`); return; }
  const rates = correctRates(ex, rows);
  const list = rows.filter((r) => r.ev.ok && (!sinif || r.sinif === sinif)).sort((a, b) => coll.compare(a.sinif, b.sinif) || coll.compare(a.ad || a.no, b.ad || b.no));
  if (!list.length) { $('rs-info').textContent = 'Yanlış defteri için puanlanmış sonuç yok.'; return; }
  const w = await pdfWriter(`${ex.ad} yanlış defteri`), title = `${ex.ad}${ex.tarih ? ' · ' + new Date(ex.tarih).toLocaleDateString('tr-TR') : ''}`;
  w.foot = 'Neden sütunu: B bilgi eksiği, D dikkatsizlik, S süre yetmedi. Hazırlayan: 4D1A Optik Okuma (bu bilgisayarda).';
  const k = kurum || {};
  for (const r of list) {
    const d = wrongBook(ex, r, rates);
    w.head = () => { w.text(k.ad || '', w.M, w.y - 10, { size: 8, color: w.C.mute }); w.text(title, w.W - w.M, w.y - 10, { size: 8, color: w.C.mute, align: 'right' }); w.y -= 18; };
    w.page();
    w.y -= 12; w.text('Yanlış defteri', w.M, w.y, { size: 15, bold: true, color: w.C.acc });
    w.text(`${r.ad || 'Kayıtsız öğrenci'} · ${r.no}${r.sinif ? ' · ' + r.sinif : ''}${d.kitapcik ? ' · ' + d.kitapcik + ' kitapçığı' : ''}`, w.W - w.M, w.y, { size: 10, bold: true, align: 'right', max: w.W - 2 * w.M - 125 });
    w.y -= 14; w.text(`Doğru ${r.ev.D} · Yanlış ${r.ev.Y} · Boş ${r.ev.B} · Net ${f2(r.ev.net)}. Soru numaraları kendi kitapçığınıza göredir.`, w.M, w.y, { size: 9, color: w.C.mute });
    w.y -= 8; w.rule(w.y, w.C.acc, 1);
    if (d.strateji && d.strateji.length) { w.y -= 4; for (const s of d.strateji) { w.y -= 12; w.text(`• ${s}`, w.M + 2, w.y, { size: 9, max: w.W - 2 * w.M - 4 }); } w.y -= 4; }
    if (!d.items.length) { w.y -= 24; w.text('Bu sınavda yanlış ya da boş soru yok. Tebrikler!', w.M, w.y, { size: 11, bold: true }); w.footer(); continue; }
    w.h(`Yanlış ve boş sorular (${d.items.length})`, 10.5);
    const hasK = d.items.some((x) => x.kazanim);
    w.table([{ t: 'Soru', w: 1, align: 'right' }, { t: 'Ders', w: 2.3 }, ...(hasK ? [{ t: 'Kazanım', w: 5.6, wrap: true }] : []), { t: 'Senin', w: 1.1 }, { t: 'Doğru', w: 1.1 }, { t: 'Kurum', w: 1.25, align: 'right' }, { t: 'Öncelik', w: 1.75 }, { t: 'Neden', w: 1.8 }],
      d.items.map((x) => [x.no, x.ders, ...(hasK ? [x.kazanim] : []), x.cevap || 'boş', x.dogru, pc(x.kurum), x.oncelik, '☐B ☐D ☐S']),
      { size: 8.5, rh: 15, color: (ri, ci) => { const x = d.items[ri], c = hasK ? 3 : 2; return ci === c && x.durum !== 'boş' ? w.C.red : ci === c + 3 && x.oncelik ? w.C.red : w.C.ink; }, bold: (ri, ci) => ci === (hasK ? 4 : 3) });
    const outs = byOutcome(d.items).filter((o) => o.sorular.length >= 2);
    if (outs.length) {
      w.h('Birden çok soruda kaçırılan kazanımlar', 10.5);
      for (const o of outs.slice(0, 8)) { w.need(14); w.y -= 12; w.text(`• ${o.kazanim}${o.ders ? ' (' + o.ders + ')' : ''}`, w.M + 2, w.y, { size: 8.5, max: w.W - 2 * w.M - 110 }); w.text(`sorular: ${o.sorular.join(', ')}`, w.W - w.M, w.y, { size: 8.5, color: w.C.mute, align: 'right' }); }
    }
    w.footer();
  }
  w.footer = () => {};
  downloadBlob(await w.save(), `yanlis-defteri-${fileSafe(ex.ad)}${sinif ? '-' + fileSafe(sinif) : ''}.pdf`);
  $('rs-info').textContent = `${list.length} öğrenci için yanlış defteri indirildi.`;
}

$('rs-defter').addEventListener('click', async () => { const b = $('rs-defter'); b.disabled = true; try { await make(); } catch (e) { fail(e); } finally { b.disabled = false; } });
$('rs-exam').addEventListener('change', () => { ack = null; });
