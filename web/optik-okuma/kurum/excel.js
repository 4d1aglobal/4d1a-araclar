// Panelin Excel dosyaları için ortak sayfa düzeni: sütun genişliği içeriğe göre, ondalıklı sütunlar iki haneli,
// başlık satırında süzgeç. X: yüklenmiş SheetJS kütüphanesi.

/** aoa: satır dizileri. head: başlık satırının sırası (üstünde sayfa adı gibi satırlar varsa). */
export function sheetOf(X, aoa, head = 0) {
  const ws = X.utils.aoa_to_sheet(aoa), cols = Math.max(0, ...aoa.map((r) => r.length)), body = aoa.slice(head);
  ws['!cols'] = Array.from({ length: cols }, (_, c) => ({ wch: Math.min(60, Math.max(5, ...body.map((r) => String(r[c] ?? '').length)) + 2) }));
  for (let c = 0; c < cols; c++) {
    if (!body.some((r) => typeof r[c] === 'number' && !Number.isInteger(r[c]))) continue;
    for (let r = head + 1; r < aoa.length; r++) { const cell = ws[X.utils.encode_cell({ r, c })]; if (cell && cell.t === 'n') cell.z = '0.00'; }
  }
  if (body.length > 2) ws['!autofilter'] = { ref: X.utils.encode_range({ s: { r: head, c: 0 }, e: { r: aoa.length - 1, c: aoa[head].length - 1 } }) };
  return ws;
}
