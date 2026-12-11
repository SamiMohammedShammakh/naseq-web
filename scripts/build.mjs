// بناء الواجهة كموقع ساكن لـ Netlify: ينسخ public/ إلى dist/ ويولّد:
//   dist/js/config.js   عنوان الخادم (API_BASE_URL)
//   dist/_redirects     وكيل /api و/media إلى الخادم + مسارات الصفحة الواحدة (SPA fallback)
//   dist/_headers       ترويسات الأمان (CSP مطابقة لما يرسله الخادم، مع نطاق الخادم في الوضع المباشر)
// المتغيرات:
//   API_BASE_URL  عنوان الخادم المنشور، مثل https://naseq-api.onrender.com (إلزامي على Netlify)
//   WEB_API_MODE  proxy (افتراضي وموصى به) | direct
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = [path.join(WEB, 'public'), path.join(WEB, '..', 'public')].find((d) => fs.existsSync(path.join(d, 'index.html')));
const OUT = path.resolve(WEB, process.env.WEB_OUT_DIR || 'dist');
const fail = (m) => { console.error(`✗ ${m}`); process.exit(1); };
if (!SRC) fail('لم أجد مجلد public/ الذي يحتوي index.html');

const onNetlify = process.env.NETLIFY === 'true';
const raw = (process.env.API_BASE_URL || '').trim().replace(/\/+$/, '');
const mode = (process.env.WEB_API_MODE || 'proxy').toLowerCase();
if (!['proxy', 'direct'].includes(mode)) fail('WEB_API_MODE يجب أن يكون proxy أو direct');
if (onNetlify && !raw) fail('ضع API_BASE_URL في إعدادات Netlify (Site configuration → Environment variables)، مثل https://naseq-api.onrender.com');
let api = '';
if (raw) {
  let u; try { u = new URL(raw); } catch { fail(`API_BASE_URL غير صالح: ${raw}`); }
  if (u.pathname !== '/' || u.search || u.hash) fail('API_BASE_URL يجب أن يكون أصل النطاق فقط (بلا مسار)، مثل https://naseq-api.onrender.com');
  if (onNetlify && u.protocol !== 'https:') fail('API_BASE_URL يجب أن يبدأ بـ https:// على Netlify');
  api = u.origin;
}
const direct = mode === 'direct' && !!api;

fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(SRC, OUT, { recursive: true });

// 1) عنوان الخادم للواجهة. في وضع الوكيل يبقى فارغًا: المتصفح يرى نطاقًا واحدًا
const base = direct ? api : '';
fs.writeFileSync(path.join(OUT, 'js/config.js'), `// مولَّد وقت البناء (${new Date().toISOString()}) — الوضع: ${direct ? 'direct' : api ? 'proxy' : 'same-origin'}
export const API_BASE = ${JSON.stringify(base)};
export const MEDIA_BASE = ${JSON.stringify(base)};
`);

// 2) التوجيه: الوكيل أولًا (لوحة الإدارة تمر عبره دائمًا لتبقى كوكيز الإدارة SameSite=Strict)، ثم الصفحة الواحدة
const redirects = [];
if (api) {
  redirects.push(`/api/*    ${api}/api/:splat    200!`);
  redirects.push(`/media/*  ${api}/media/:splat  200!`);
}
redirects.push('/admin     /admin/index.html  200');
redirects.push('/admin/*   /admin/index.html  200');
redirects.push('/*         /index.html        200');
fs.writeFileSync(path.join(OUT, '_redirects'), redirects.join('\n') + '\n');

// 3) ترويسات الأمان — نفس سياسة الخادم (server/lib/security.js)، مع نطاق الخادم في الوضع المباشر فقط
const extra = direct ? ` ${api}` : '';
const csp = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob:${extra}`,
  "font-src 'self'",
  `connect-src 'self' blob: data:${extra}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');
fs.writeFileSync(path.join(OUT, '_headers'), `/*
  Content-Security-Policy: ${csp}
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
  Cross-Origin-Opener-Policy: same-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(self)
  Strict-Transport-Security: max-age=31536000; includeSubDomains
/fonts/*
  Cache-Control: public, max-age=2592000, immutable
/vendor/*
  Cache-Control: public, max-age=2592000, immutable
/js/config.js
  Cache-Control: no-cache
`);

const files = fs.readdirSync(OUT, { recursive: true }).length;
console.log(`✓ البناء: ${path.relative(process.cwd(), OUT) || OUT} (${files} ملفًا) — الوضع: ${direct ? 'direct' : api ? 'proxy' : 'same-origin'}${api ? ` → ${api}` : ''}`);
