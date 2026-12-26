'use strict';
// Güncelleme denemesi için yerel dosya sunucusu; istekleri ve gelen kimlik başlığını kayda yazar.
const http = require('http');
const fs = require('fs');
const path = require('path');
const [dir, log] = process.argv.slice(2);
fs.writeFileSync(log, '');
http.createServer((req, res) => {
  const f = path.join(dir, path.basename(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  fs.appendFileSync(log, `${req.method} ${req.url} kimlik: ${req.headers['x-user-staging-id'] || 'yok'}\n`);
  if (!fs.existsSync(f)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-length': fs.statSync(f).size });
  fs.createReadStream(f).pipe(res);
}).listen(8123, '127.0.0.1');
