// Sentetik "yayınevi formu" üretici (testler için). Tarayıcıda çalışır.
window.makePublisherForm = function (o) {
  o = o || {};
  const W = 1240, H = 1754, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  const pink = '#e8789a';
  // hizalama kareleri ve sol kenarda zamanlama izleri
  x.fillStyle = '#000';
  for (const [cx, cy] of [[60, 60], [1180, 60], [1180, 1694], [60, 1694]]) x.fillRect(cx - 15, cy - 15, 30, 30);
  for (let y = 140; y < 1640; y += 40) x.fillRect(40, y, 22, 9);
  x.font = 'bold 30px sans-serif'; x.fillText('DENEME SINAVI CEVAP FORMU', 150, 120);
  x.strokeStyle = pink; x.lineWidth = 2; x.strokeRect(150, 150, 560, 90);
  x.fillStyle = pink; x.font = '16px sans-serif'; x.fillText('ADI SOYADI', 158, 170);
  const G = {
    no: { x0: 800, dx: 38, y0: 320, dy: 36, cols: 6 },
    book: { x0: 900, dx: 60, y: 200 },
    ans: [{ x0: 200, y0: 780 }, { x0: 650, y0: 780 }], dx: 38, dy: 40, per: 20, r: 13,
  };
  const ring = (cx, cy, t) => { x.strokeStyle = pink; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, G.r, 0, 7); x.stroke(); x.fillStyle = pink; x.font = '14px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, cx, cy + 1); x.textAlign = 'start'; x.textBaseline = 'alphabetic'; };
  for (let col = 0; col < G.no.cols; col++) for (let d = 0; d < 10; d++) ring(G.no.x0 + G.no.dx * col, G.no.y0 + G.no.dy * d, String(d));
  ring(G.book.x0, G.book.y, 'A'); ring(G.book.x0 + G.book.dx, G.book.y, 'B');
  x.fillStyle = '#000'; x.font = '15px sans-serif'; x.fillText('KİTAPÇIK', 880, 175); x.fillText('ÖĞRENCİ NO', 800, 295);
  const ctr = (q, k) => { const b = G.ans[Math.floor(q / G.per)], r = q % G.per; return [b.x0 + G.dx * k, b.y0 + G.dy * r]; };
  for (let q = 0; q < 40; q++) { const p = ctr(q, 0); x.fillStyle = '#000'; x.font = '15px sans-serif'; x.fillText(String(q + 1), p[0] - 48, p[1] + 5); for (let k = 0; k < 5; k++) { const pp = ctr(q, k); ring(pp[0], pp[1], 'ABCDE'[k]); } }
  // kurşun kalem işaretleri
  let seed = o.seed || 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const mark = (cx, cy, light) => { const n = 90; for (let i = 0; i < n; i++) { const a = rnd() * 6.283, rr = Math.sqrt(rnd()) * (G.r - 2); const v = (light ? 150 : 55) + Math.round(rnd() * 30); x.fillStyle = `rgb(${v},${v},${v + 5})`; x.beginPath(); x.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 3.2, 0, 7); x.fill(); } };
  (o.answers || '').split('').forEach((ch, q) => { const k = 'ABCDE'.indexOf(ch); if (k >= 0) { const p = ctr(q, k); mark(p[0], p[1]); } if (ch === '*') { for (const k2 of [0, 2]) { const p = ctr(q, k2); mark(p[0], p[1]); } } });
  (o.no || '').split('').forEach((ch, col) => mark(G.no.x0 + G.no.dx * col, G.no.y0 + G.no.dy * Number(ch)));
  if (o.booklet) mark(G.book.x0 + G.book.dx * 'AB'.indexOf(o.booklet), G.book.y);
  if (o.name) { x.fillStyle = '#123'; x.font = 'italic 34px serif'; x.fillText(o.name, 180, 220); }
  if (!o.rot && !o.scale && !o.dx && !o.dy) return { canvas: c, G, ctr };
  // tarama bozulması: dönme, ölçek, kayma, gürültü
  const out = document.createElement('canvas'); out.width = Math.round(W * (o.outScale || 1)); out.height = Math.round(H * (o.outScale || 1));
  const y = out.getContext('2d'); y.fillStyle = '#f4f4f0'; y.fillRect(0, 0, out.width, out.height);
  y.translate(out.width / 2 + (o.dx || 0), out.height / 2 + (o.dy || 0)); y.rotate((o.rot || 0) * Math.PI / 180); const s = (o.scale || 1) * (o.outScale || 1); y.scale(s, s); y.translate(-W / 2, -H / 2);
  y.drawImage(c, 0, 0); y.setTransform(1, 0, 0, 1, 0, 0);
  const id = y.getImageData(0, 0, out.width, out.height); for (let i = 0; i < id.data.length; i += 4) { const nz = (rnd() - 0.5) * 24; id.data[i] += nz; id.data[i + 1] += nz; id.data[i + 2] += nz; } y.putImageData(id, 0, 0);
  return { canvas: out, G, ctr };
};
window.publisherTemplate = function () {
  const r = 13;
  return {
    ad: 'Deneme yayın formu', tw: 1240, th: 1754, kanal: 'kirmizi',
    isaretler: [[60, 60], [1180, 60], [1180, 1694], [60, 1694]].map(([x, y]) => ({ x, y, a: 900 })),
    alanlar: [
      { tur: 'cevap', bas: 1, adet: 20, sik: 5, p1: [200, 780], p2: [352, 780], p3: [200, 1540] },
      { tur: 'cevap', bas: 21, adet: 20, sik: 5, p1: [650, 780], p2: [802, 780], p3: [650, 1540] },
      { tur: 'numara', hane: 6, p1: [800, 320], p2: [990, 320], p3: [800, 644] },
      { tur: 'kitapcik', secenek: 'AB', p1: [900, 200], p2: [960, 200] },
      { tur: 'ad', p1: [150, 150], p2: [710, 240] },
    ],
  };
};
