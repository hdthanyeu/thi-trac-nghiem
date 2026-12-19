// Chạy thử trên máy: MEMORY_DB=1 ADMIN_PASSWORD=matkhauthu node dev.js
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import handler from './api/index.js';
const types = { svg: 'image/svg+xml', html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css', jpg: 'image/jpeg', woff2: 'font/woff2', json: 'application/json' };
http.createServer(async (req, res) => {
  if (req.url === '/api') {
    let b = ''; for await (const c of req) b += c;
    req.body = b;
    res.status = c => (res.statusCode = c, res);
    res.json = o => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
    return handler(req, res);
  }
  const f = req.url.split('?')[0].replace(/^\/$/, '/index.html').replace(/^\/giaovien\/?$/, '/admin.html');
  if (!/^\/[\w.-]+(\/[\w.-]+)*$/.test(f) || f.includes('..')) { res.statusCode = 404; return res.end(); }
  try { const d = await readFile(new URL('./public' + f, import.meta.url)); res.setHeader('Content-Type', types[f.split('.').pop()] || 'text/plain'); res.end(d); }
  catch { res.statusCode = 404; res.end('404'); }
}).listen(process.env.PORT || 3000);
