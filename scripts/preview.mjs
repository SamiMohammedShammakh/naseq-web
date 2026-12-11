// معاينة محلية لمجلد dist كما يقدّمه Netlify تقريبًا: يقرأ _redirects (وكيل 200 + إعادة كتابة SPA) و_headers.
// الاستخدام: API_BASE_URL=http://127.0.0.1:3000 npm run build && npm run preview   (المنفذ 8888، أو PORT)
// للتطوير والاختبار فقط؛ ليس خادم إنتاج.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.resolve(WEB, process.env.WEB_OUT_DIR || 'dist');
const PORT = Number(process.env.PORT || 8888);
const HOST = process.env.HOST || '127.0.0.1';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.glb': 'model/gltf-binary' };

const rules = fs.readFileSync(path.join(DIST, '_redirects'), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => {
  const [from, to, status = '301'] = l.split(/\s+/);
  return { from, to, status: parseInt(status, 10), force: status.endsWith('!') };
});
const headerBlocks = [];
{
  let cur = null;
  for (const line of fs.readFileSync(path.join(DIST, '_headers'), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    if (!/^\s/.test(line)) { cur = { pattern: line.trim(), headers: {} }; headerBlocks.push(cur); continue; }
    const i = line.indexOf(':'); cur.headers[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
}
const matches = (pattern, p) => (pattern.endsWith('/*') ? p === pattern.slice(0, -2) || p.startsWith(pattern.slice(0, -1)) : p === pattern);
const fileFor = (p) => { const f = path.join(DIST, decodeURIComponent(p)); return f.startsWith(DIST) && fs.existsSync(f) && fs.statSync(f).isFile() ? f : null; };

function sendFile(res, f, status = 200, urlPath = '/') {
  const h = { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' };
  for (const b of headerBlocks) if (matches(b.pattern, urlPath)) Object.assign(h, b.headers);
  delete h['Strict-Transport-Security']; // محليًا عبر http
  res.writeHead(status, h);
  fs.createReadStream(f).pipe(res);
}

function proxy(req, res, target) {
  const u = new URL(target);
  const headers = { ...req.headers, host: u.host, 'x-forwarded-for': req.socket.remoteAddress, 'x-forwarded-host': req.headers.host };
  const up = http.request({ hostname: u.hostname, port: u.port || 80, path: u.pathname + u.search, method: req.method, headers }, (r) => {
    res.writeHead(r.statusCode, r.headers);
    r.pipe(res);
  });
  up.on('error', () => { res.writeHead(502, { 'content-type': 'application/json' }); res.end('{"error":"تعذّر الوصول إلى الخادم"}'); });
  req.pipe(up);
}

http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const p = url.pathname;
  for (const r of rules) {
    const isSplat = r.from.endsWith('/*');
    if (!matches(r.from, p)) continue;
    if (!r.force && fileFor(p)) break; // Netlify: الملف الموجود يُقدَّم قبل قاعدة غير مفروضة
    const splat = isSplat ? p.slice(r.from.length - 1) : '';
    const to = r.to.replace(':splat', splat);
    if (/^https?:\/\//.test(to)) return proxy(req, res, to + url.search);
    const f = fileFor(to);
    if (f) return sendFile(res, f, r.status, p);
  }
  const f = fileFor(p === '/' ? '/index.html' : p);
  if (f) return sendFile(res, f, 200, p);
  res.writeHead(404); res.end('Not found');
}).listen(PORT, HOST, () => console.log(`معاينة Netlify المحلية: http://${HOST}:${PORT}  (${rules.length} قاعدة توجيه)`));
