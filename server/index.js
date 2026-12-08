import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { handleApi } from './api.js';
import { ROOT } from './store.js';

const PUBLIC = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 4747);
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

function sendFile(file, req, res, stat) {
  const ext = path.extname(file).toLowerCase();
  const etag = `W/"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { etag });
    return res.end();
  }
  res.writeHead(200, {
    'content-type': MIME[ext] || 'application/octet-stream',
    'content-length': stat.size,
    'last-modified': stat.mtime.toUTCString(),
    etag,
    'cache-control': ext === '.png' || ext === '.svg' ? 'public, max-age=86400' : 'no-cache',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'x-frame-options': 'SAMEORIGIN'
  });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

function serveStatic(req, res, url) {
  let p;
  try {
    p = decodeURIComponent(url.pathname);
  } catch {
    return res.writeHead(400).end('Bad request');
  }
  if (p === '/' || p === '') p = '/index.html';
  const target = path.join(PUBLIC, path.normalize(p));
  if (target !== PUBLIC && !target.startsWith(PUBLIC + path.sep)) {
    return res.writeHead(403).end('Forbidden');
  }
  fs.stat(target, (err, stat) => {
    if (err || !stat.isFile()) {
      const wantsHtml = (req.headers.accept || '').includes('text/html');
      if (req.method === 'GET' && wantsHtml) {
        const index = path.join(PUBLIC, 'index.html');
        return fs.stat(index, (e2, s2) => (e2 ? res.writeHead(404).end('Not found') : sendFile(index, req, res, s2)));
      }
      return res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
    }
    sendFile(target, req, res, stat);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname.startsWith('/api/')) return handleApi(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.writeHead(405, { allow: 'GET, HEAD' }).end('Method not allowed');
  }
  serveStatic(req, res, url);
});

server.listen(PORT, HOST, () => {
  const url = `http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`;
  console.log('');
  console.log('  知星  Zhīxīng  —  Chinese you actually use');
  console.log(`  ${url}`);
  console.log('');
  console.log('  local-first · single user · data in ./data');
  console.log('');
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
  });
}
