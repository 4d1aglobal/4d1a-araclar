// Kurum sekmesi → Yıl devri: şube yükseltme (geri alınabilir), mezunlar, eski sınavların arşivi. Veri bu bilgisayarda kalır.
import { showError, friendlyError, downloadBlob } from '../../assets/js/ba.js';
import * as DB from './db.js';
import { askPassword, yedekGovdesi } from './parola.js';
import { rolloverPlan, applyRollover, planWarnings, examsBefore } from './yildevri.js';

const $ = (id) => document.getElementById(id);
const fail = (err) => { console.error(err); showError($('kp-error'), friendlyError(err)); };
const reload = () => window.dispatchEvent(new CustomEvent('kp-reload'));
const UNDO = 'yildevri';
let plan = [], archived = null;

function defaults() {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth() + 1;
  // eğitim yılı eylülde başlar: haziran–aralık arası "bu yılın mezunu", ocak–mayıs arası önceki yılın
  if (!$('yd-yil').value) $('yd-yil').value = String(m >= 6 ? y : y - 1);
  if (!$('yd-gun').value) $('yd-gun').value = `${m >= 9 ? y : y - 1}-09-01`;
}

async function preview() {
  const students = await DB.all('ogrenci');
  plan = rolloverPlan(students, +$('yd-son').value);
  const tb = $('yd-plan'); tb.textContent = '';
  if (!plan.length) { $('yd-plan-box').hidden = false; $('yd-plan-info').textContent = 'Taşınacak öğrenci yok.'; $('yd-apply').disabled = true; return; }
  plan.forEach((p, i) => {
    const tr = document.createElement('tr'), a = document.createElement('td'), n = document.createElement('td'), c = document.createElement('td');
    a.textContent = p.eski || '(şubesiz)'; n.textContent = p.n; n.className = 'n';
    if (p.mezun) { c.textContent = `Mezun ${$('yd-yil').value}`; c.className = 'kp-muted'; }
    else { const inp = document.createElement('input'); inp.value = p.yeni; inp.maxLength = 30; inp.setAttribute('aria-label', `${p.eski || 'şubesiz'} öğrencilerinin yeni şubesi`); inp.addEventListener('input', () => { plan[i].yeni = inp.value.trim(); info(); }); c.append(inp); }
    tr.append(a, n, c); tb.append(tr);
  });
  $('yd-plan-box').hidden = false; $('yd-apply').disabled = false; info();
}
function info() {
  const w = planWarnings(plan), mez = plan.filter((p) => p.mezun).reduce((t, p) => t + p.n, 0), mv = plan.filter((p) => !p.mezun && p.yeni !== p.eski).reduce((t, p) => t + p.n, 0);
  $('yd-plan-info').textContent = [`${mv} öğrenci yeni şubesine taşınacak, ${mez} öğrenci mezun olarak işaretlenecek. Sonuçlar ve geçmiş sınavlar değişmez; işlem geri alınabilir.`, ...w].join(' ');
  $('yd-apply').disabled = !!w.length;
}

async function apply() {
  const students = await DB.all('ogrenci'), yil = $('yd-yil').value.trim() || String(new Date().getFullYear());
  const changed = applyRollover(students, plan, yil);
  if (!changed.length) { $('yd-info').textContent = 'Değişecek öğrenci yok.'; return; }
  const before = new Map(students.map((s) => [s.id, s]));
  await DB.put('ayar', { id: UNDO, tarih: new Date().toISOString(), eski: changed.map((s) => ({ id: s.id, sinif: before.get(s.id).sinif || '', mezun: before.get(s.id).mezun || null })) });
  await DB.putMany('ogrenci', changed);
  $('yd-plan-box').hidden = true; reload(); await undoState();
  $('yd-info').textContent = `${changed.length} öğrencinin şubesi güncellendi.`;
}

async function undoState() {
  const u = await DB.get('ayar', UNDO), b = $('yd-undo');
  b.hidden = !u; if (u) b.textContent = `Son yıl devrini geri al (${new Date(u.tarih).toLocaleDateString('tr-TR')}, ${u.eski.length} öğrenci)`;
}
async function undo() {
  const u = await DB.get('ayar', UNDO); if (!u) return;
  const students = new Map((await DB.all('ogrenci')).map((s) => [s.id, s])), back = [];
  for (const e of u.eski) { const s = students.get(e.id); if (!s) continue; const r = { ...s, sinif: e.sinif }; if (e.mezun) r.mezun = e.mezun; else delete r.mezun; delete r.eskiSinif; back.push(r); }
  await DB.putMany('ogrenci', back); await DB.del('ayar', UNDO);
  reload(); await undoState(); $('yd-info').textContent = `Yıl devri geri alındı: ${back.length} öğrenci eski şubesine döndü.`;
}

async function archive() {
  const gun = $('yd-gun').value; if (!gun) { $('yd-info').textContent = 'Önce bir tarih seçin.'; return; }
  const list = examsBefore(await DB.all('sinav'), gun);
  if (!list.length) { $('yd-info').textContent = 'Bu tarihten önce sınav yok.'; $('yd-remove').disabled = true; return; }
  // arşiv, o anki bütün verinin yedeğidir: Kurum sekmesindeki "Yedekten geri yükle" ile açılır
  // arşiv de yedek gibi parolayla şifrelenebilir (öğrenci bilgisi içerir; parola iki kez, inen dosya doğrulanır)
  const pw = await askPassword({ title: 'Arşivi şifrele', text: 'Arşiv dosyası öğrenci bilgileri içerir. Parola yazarsanız dosya şifrelenir (en az 8 karakter, unutulursa açılamaz). Şifresiz için boş bırakıp Tamam\'a basın.', confirm: true, allowEmpty: true });
  if (pw === null) return;
  const data = { ...(await DB.backup()), arsiv: { gun, sinavlar: list.map((e) => ({ id: e.id, ad: e.ad, tarih: e.tarih })) } };
  downloadBlob(new Blob([await yedekGovdesi(data, pw)], { type: 'application/json' }), `optik-arsiv-${gun}${pw ? '-sifreli' : ''}.json`);
  archived = { gun, ids: list.map((e) => e.id) };
  $('yd-remove').disabled = false; $('yd-remove').textContent = `${list.length} sınavı panelden kaldır`; delete $('yd-remove').dataset.sure;
  $('yd-info').textContent = `${list.length} sınav arşiv dosyasına yazıldı. Dosyayı güvenli bir yere kaydettiğinizden emin olun; geri yüklemek için "Yedekten geri yükle"yi kullanın.`;
}
async function remove() {
  const b = $('yd-remove');
  if (!archived || archived.gun !== $('yd-gun').value) { b.disabled = true; $('yd-info').textContent = 'Önce bu tarih için arşiv dosyasını indirin.'; return; }
  if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = `Emin misiniz? ${archived.ids.length} sınav ve sonuçları silinecek`; return; }
  for (const id of archived.ids) await DB.deleteExam(id);
  $('yd-info').textContent = `${archived.ids.length} sınav ve sonuçları panelden kaldırıldı. Arşiv dosyası elinizde.`;
  archived = null; b.disabled = true; b.textContent = 'Arşivlenen sınavları panelden kaldır'; delete b.dataset.sure; reload();
}

const undoBtn = document.createElement('button'); undoBtn.id = 'yd-undo'; undoBtn.type = 'button'; undoBtn.className = 'ba-btn'; undoBtn.hidden = true;
$('yd-preview').after(undoBtn);
$('yd-preview').addEventListener('click', () => preview().catch(fail));
$('yd-son').addEventListener('change', () => { if (!$('yd-plan-box').hidden) preview().catch(fail); });
$('yd-apply').addEventListener('click', () => apply().catch(fail));
undoBtn.addEventListener('click', () => undo().catch(fail));
$('yd-archive').addEventListener('click', () => archive().catch(fail));
$('yd-remove').addEventListener('click', () => remove().catch(fail));
$('yd-gun').addEventListener('change', () => { if (!archived || archived.gun !== $('yd-gun').value) $('yd-remove').disabled = true; });
$('tab-kurum').addEventListener('click', () => { defaults(); undoState().catch(fail); });
defaults(); undoState().catch(() => {});
