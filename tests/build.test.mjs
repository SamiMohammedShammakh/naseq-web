// اختبارات بناء Netlify: config.js و_redirects و_headers لكل وضع، ورفض الإعدادات الخاطئة.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const build = (env) => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'naseq-web-'));
  const r = spawnSync(process.execPath, ['scripts/build.mjs'], { cwd: WEB, env: { PATH: process.env.PATH, WEB_OUT_DIR: out, ...env }, encoding: 'utf8' });
  const read = (f) => fs.readFileSync(path.join(out, f), 'utf8');
  return { r, out, read };
};

test('وضع الوكيل (الافتراضي): config فارغ، /api و/media تمر عبر وكيل مفروض، والصفحة الواحدة', () => {
  const { r, read, out } = build({ NETLIFY: 'true', API_BASE_URL: 'https://naseq-api.onrender.com/' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(read('js/config.js'), /API_BASE = ""/);
  const red = read('_redirects').split('\n');
  assert.match(red[0], /^\/api\/\*\s+https:\/\/naseq-api\.onrender\.com\/api\/:splat\s+200!$/);
  assert.match(red[1], /^\/media\/\*\s+https:\/\/naseq-api\.onrender\.com\/media\/:splat\s+200!$/);
  assert.ok(red.some((l) => /^\/admin\/\*\s+\/admin\/index\.html\s+200$/.test(l)));
  assert.match(red.filter(Boolean).at(-1), /^\/\*\s+\/index\.html\s+200$/, 'SPA fallback آخر قاعدة');
  const h = read('_headers');
  assert.match(h, /Content-Security-Policy: default-src 'self'/);
  assert.match(h, /connect-src 'self' blob: data:;/, 'لا نطاقات خارجية في وضع الوكيل');
  assert.match(h, /frame-ancestors 'none'/);
  for (const f of ['index.html', 'admin/index.html', 'js/store/app.js', 'brand/mark.svg']) assert.ok(fs.existsSync(path.join(out, f)), f);
});

test('الوضع المباشر: config يحمل عنوان الخادم، وCSP تسمح به وحده', () => {
  const { r, read } = build({ NETLIFY: 'true', API_BASE_URL: 'https://naseq-api.onrender.com', WEB_API_MODE: 'direct' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(read('js/config.js'), /API_BASE = "https:\/\/naseq-api\.onrender\.com"/);
  assert.match(read('_headers'), /connect-src 'self' blob: data: https:\/\/naseq-api\.onrender\.com;/);
  assert.match(read('_redirects'), /^\/api\/\*/m, 'لوحة الإدارة تبقى عبر الوكيل');
});

test('رفض الإعدادات الخاطئة على Netlify', () => {
  assert.equal(build({ NETLIFY: 'true' }).r.status, 1, 'API_BASE_URL إلزامي');
  assert.equal(build({ NETLIFY: 'true', API_BASE_URL: 'http://naseq-api.onrender.com' }).r.status, 1, 'https فقط');
  assert.equal(build({ NETLIFY: 'true', API_BASE_URL: 'https://x.onrender.com/api' }).r.status, 1, 'بلا مسار');
  assert.equal(build({ NETLIFY: 'true', API_BASE_URL: 'https://x.onrender.com', WEB_API_MODE: 'magic' }).r.status, 1);
  const local = build({});
  assert.equal(local.r.status, 0, 'محليًا بلا عنوان = نفس النطاق');
  assert.doesNotMatch(local.read('_redirects'), /\/api\//);
});
