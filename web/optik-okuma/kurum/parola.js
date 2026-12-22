// Parola penceresi ve parolalı yedek gövdesi (Kurum sekmesindeki yedek ile yıl devri arşivi aynı yolu kullanır).
import * as DB from './db.js';

const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };

/**
 * Parola penceresi: gizli alan, isteğe bağlı ikinci giriş (yazım hatası yedeği kalıcı olarak açılamaz yapmasın).
 * Döner: parola, boş dize (parolasız) ya da null (vazgeçildi).
 */
export function askPassword({ title, text, confirm = false, allowEmpty = false }) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog'); dlg.className = 'kp-dialog'; dlg.setAttribute('aria-label', title);
    const form = document.createElement('form'); form.method = 'dialog';
    const h = el('h3', title, 'kp-h3'), p = el('p', text), err = el('p', '', 'kp-low'); err.setAttribute('role', 'alert');
    const mk = (lbl) => { const f = el('label', lbl, 'ba-field'), i = document.createElement('input'); i.type = 'password'; i.autocomplete = 'new-password'; f.append(i); return [f, i]; };
    const [f1, i1] = mk('Parola'), [f2, i2] = confirm ? mk('Parolayı yeniden yazın') : [null, null];
    const ok = el('button', 'Tamam', 'ba-btn ba-btn-primary'), no = el('button', 'Vazgeç', 'ba-btn'); ok.type = 'submit'; no.type = 'button';
    const bar = el('div', null, 'kp-bar'); bar.append(ok, no);
    form.append(h, p, f1, ...(f2 ? [f2] : []), err, bar); dlg.append(form); document.body.append(dlg);
    const done = (v) => { dlg.close(); dlg.remove(); resolve(v); };
    no.addEventListener('click', () => done(null));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = i1.value;
      if (!v && allowEmpty && !(i2 && i2.value)) { done(''); return; }
      if (!v) { err.textContent = 'İlk kutuya parolayı yazın.'; i1.focus(); return; }
      if (v.length < 8) { err.textContent = 'Parola en az 8 karakter olmalı.'; i1.focus(); return; }
      if (confirm && v !== i2.value) { err.textContent = 'İki parola aynı değil.'; i2.focus(); return; }
      done(v);
    });
    dlg.showModal(); i1.focus();
  });
}
/** Yedek gövdesi: parola varsa şifreler ve hemen çözerek doğrular (kayıt sayıları tutmazsa hata verir). */
export async function yedekGovdesi(d, pw) {
  if (!pw) return JSON.stringify(d);
  const enc = await DB.encryptBackup(d, pw), geri = await DB.decryptBackup(JSON.parse(JSON.stringify(enc)), pw);
  for (const k of ['ogrenci', 'sinav', 'sonuc']) if ((geri[k] || []).length !== (d[k] || []).length) throw new Error('Şifreli yedek doğrulanamadı; yedek indirilmedi. Yeniden deneyin.');
  return JSON.stringify(enc);
}
