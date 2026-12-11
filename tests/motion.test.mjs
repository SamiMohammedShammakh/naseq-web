// قواعد الحركات في motion.css: transform/opacity فقط، ومدد بين 200 و700ms، وقسم تقليل الحركة.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = [path.join(WEB, 'public'), path.join(WEB, '..', 'public')].find((d) => fs.existsSync(path.join(d, 'css', 'motion.css')));
const css = fs.readFileSync(path.join(SRC, 'css', 'motion.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const LAYOUT = /\b(width|height|top|left|right|bottom|margin|padding|inset)\b/;

test('motion.css: لا تحريك لخصائص التخطيط في transition أو @keyframes', () => {
  for (const m of css.matchAll(/transition:\s*([^;}]+)/g)) {
    if (/^none/.test(m[1].trim())) continue;
    for (const part of m[1].split(',')) assert.doesNotMatch(part.trim().split(/\s+/)[0], LAYOUT, `transition: ${m[1]}`);
  }
  for (const k of css.matchAll(/@keyframes\s+([\w-]+)\s*\{([\s\S]*?\})\s*\}/g)) {
    const props = [...k[2].matchAll(/([a-z-]+)\s*:/g)].map((x) => x[1]);
    for (const p of props) assert.ok(['opacity', 'transform'].includes(p), `@keyframes ${k[1]} يحرّك ${p}`);
  }
});

test('motion.css: المدد بين 200 و700ms (عدا الحلقات الهادئة والضغط الفوري)', () => {
  const vars = Object.fromEntries([...css.matchAll(/--dur-(\d):\s*(\d+)ms/g)].map((m) => [m[1], Number(m[2])]));
  assert.deepEqual(Object.values(vars).every((v) => v >= 200 && v <= 700), true, JSON.stringify(vars));
  for (const m of css.matchAll(/(?:animation|transition)[^;{}]*?(?<![\w.])(\d*\.?\d+)(ms|s)\b/g)) {
    const ms = m[2] === 's' ? Number(m[1]) * 1000 : Number(m[1]);
    const line = m[0];
    if (/infinite|scrollHint|spotPulse|transition-duration|delay/.test(line) || ms < 100) continue; // التأخير ليس مدة
    assert.ok(ms >= 200 && ms <= 700, `${line} → ${ms}ms`);
  }
});

test('motion.css: قسم تقليل الحركة يلغي الإخفاء والانتقالات الكبيرة', () => {
  const block = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.ok(block.length > 20, 'قسم تقليل الحركة موجود');
  for (const sel of ['.rv', 'img.lz', '::view-transition']) assert.ok(block.includes(sel), sel);
});
