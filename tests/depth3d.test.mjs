// قواعد طبقة الحركات ثلاثية الأبعاد: مشروطة بـ data-3d، ولا تحريك لخصائص التخطيط، وتقليل الحركة يعطّلها،
// والمفتاح (flags3d.js) يحترم تقليل الحركة والجهاز الضعيف واختيار الزائر. ملفات ثابتة: لا متصفح هنا.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = [path.join(WEB, 'public'), path.join(WEB, '..', 'public')].find((d) => fs.existsSync(path.join(d, 'css', 'depth3d.css')));
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const css = strip(fs.readFileSync(path.join(SRC, 'css', 'depth3d.css'), 'utf8'));
const flags = fs.readFileSync(path.join(SRC, 'js/store/flags3d.js'), 'utf8');
const depth = fs.readFileSync(path.join(SRC, 'js/store/depth3d.js'), 'utf8');
const app = fs.readFileSync(path.join(SRC, 'js/store/app.js'), 'utf8');
const index = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
const LAYOUT = /^(width|height|top|left|right|bottom|margin|padding|inset)/;

test('depth3d.css: كل قاعدة تأثير مشروطة بـ html[data-3d="on"] داخل تفضيل «بلا تقليل حركة»', () => {
  const m = css.match(/@media \(prefers-reduced-motion: no-preference\) \{([\s\S]*)\n\}\n@media \(prefers-reduced-motion: reduce\)/);
  assert.ok(m, 'كتلة no-preference غير موجودة');
  const selectors = [...m[1].matchAll(/(?:^|\n)\s*([^@{}\n][^{}]*)\{/g)].map((x) => x[1].trim()).filter((s) => !/^@|^\d|^from|^to/.test(s));
  const bad = selectors.filter((s) => !s.split(',').every((p) => p.trim().startsWith('html[data-3d="on"]')));
  assert.deepEqual(bad, [], 'قواعد غير مشروطة: ' + bad.join(' | '));
});

test('depth3d.css: لا تحريك لخصائص التخطيط في transition أو @keyframes', () => {
  for (const m of css.matchAll(/transition:\s*([^;}]+)/g)) {
    for (const part of m[1].split(',')) assert.doesNotMatch(part.trim().split(/\s+/)[0], LAYOUT, `transition: ${m[1]}`);
  }
  for (const k of css.matchAll(/@keyframes\s+([\w-]+)\s*\{([\s\S]*?\})\s*\}/g)) {
    for (const p of [...k[2].matchAll(/([a-z-]+)\s*:/g)].map((x) => x[1])) assert.ok(['opacity', 'transform'].includes(p), `@keyframes ${k[1]} يحرّك ${p}`);
  }
});

test('depth3d.css: المفتاح يُخفى عند تقليل الحركة، والملف مرتبط في index.html بعد motion.css', () => {
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.m3d-toggle \{ display: none; \} \}/);
  assert.ok(index.indexOf('/css/depth3d.css') > index.indexOf('/css/motion.css') && index.includes('/css/motion.css'));
});

test('flags3d.js: تقليل الحركة والجهاز الضعيف واختيار الزائر وحارس الإطارات', () => {
  assert.match(flags, /prefers-reduced-motion: reduce/);
  assert.match(flags, /hardwareConcurrency\s*<=\s*2/);
  assert.match(flags, /deviceMemory\s*<=\s*2/);
  assert.match(flags, /naseq_3d/);
  // تقليل الحركة يسبق أي اختيار محفوظ
  assert.ok(flags.indexOf('if (reduced()) return false') < flags.indexOf("store.get()"));
  assert.match(depth, /forced\(\)/, 'الاختيار الصريح يتجاوز الحارس');
  assert.match(depth, /sessionOff\(\)/, 'الحارس يوقف الجلسة فقط');
});

test('depth3d.js: لا يلمس التخزين الدائم عند الإيقاف التلقائي، ويقتصر على الفأرة للميلان', () => {
  const sessionOffFn = flags.match(/export function sessionOff\(\)[^\n]*/)[0];
  assert.doesNotMatch(sessionOffFn, /store\.set/);
  assert.match(depth, /pointerType !== 'mouse'/);
});

test('app.js: المفتاح في التذييل ومُحمَّل مع الطبقة بعد الصورة الرئيسية، وflags3d صغير', () => {
  assert.match(app, /id="m3dToggle"/);
  assert.match(app, /import\('\.\/depth3d\.js'\)/);
  assert.ok(fs.statSync(path.join(SRC, 'js/store/flags3d.js')).size < 3000, 'flags3d.js يُحمَّل مع الصفحة الأولى فيجب أن يبقى صغيرًا');
});
