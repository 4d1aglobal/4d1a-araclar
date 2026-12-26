// Sınav formundaki şablon seçimi: gruplu liste ve seçilen şablonun süresi ile kaynağı.
import { TEMPLATES, TEMPLATE_GROUPS, tplById, templateNote } from './sablon.js';

/** Şablon listesini gruplarıyla doldurur ve formun üst bölümünün altına bilgi satırını ekler. */
export function fillTemplates(sel) {
  for (const t of TEMPLATES) if (!t.grup) sel.add(new Option(t.ad, t.id));
  for (const g of TEMPLATE_GROUPS) {
    const og = document.createElement('optgroup'); og.label = g;
    for (const t of TEMPLATES) if (t.grup === g) og.append(new Option(t.ad, t.id));
    sel.append(og);
  }
  const info = document.createElement('div'); info.className = 'kp-muted'; info.id = 'ex-tpl-info';
  sel.closest('.kp-grid').after(info); // ızgaranın altında, tam genişlikte: dar sütunda satırları kaydırıyordu
  sel.setAttribute('aria-describedby', info.id);
}
export function showTemplateNote(sel) { document.getElementById('ex-tpl-info').textContent = templateNote(tplById(sel.value)); }
