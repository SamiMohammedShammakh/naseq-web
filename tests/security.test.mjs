// ضوابط الواجهة التي لا تحتاج متصفحًا: ترميز المخرجات، ولا سكربتات مضمّنة، ولا أسرار في الملفات المرسلة للمتصفح.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = [path.join(WEB, 'public'), path.join(WEB, '..', 'public')].find((d) => fs.existsSync(path.join(d, 'index.html')));
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const files = walk(PUB).filter((f) => /\.(html|js|css)$/.test(f) && !f.includes(`${path.sep}vendor${path.sep}`));

test('دالة esc ترمّز كل محارف HTML الخطرة', async () => {
  const src = fs.readFileSync(path.join(PUB, 'js/store/core.js'), 'utf8');
  const def = src.match(/const ESC = (\{[^}]+\});\s*export const esc = (\(s\) => [^;]+);/);
  assert.ok(def, 'ESC وesc موجودتان');
  const esc = new Function(`const ESC = ${def[1]}; return ${def[2]};`)();
  assert.equal(esc('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  assert.equal(esc("'`&"), '&#39;&#96;&amp;');
  assert.equal(esc(null), '');
});

test('safeUrl يقبل /media و/brand فقط', () => {
  const src = fs.readFileSync(path.join(PUB, 'js/store/core.js'), 'utf8');
  assert.match(src, /export const safeUrl = \(u\) => \(typeof u === 'string' && \/\^\\\/\(media\|brand\)\\\//);
  assert.match(src, /!u\.includes\('\.\.'\)/);
});

test('لا سكربتات مضمّنة في HTML (تعمل مع CSP script-src self)', () => {
  for (const f of files.filter((x) => x.endsWith('.html'))) {
    const html = fs.readFileSync(f, 'utf8');
    for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
      assert.match(m[1], /\bsrc=/, `${path.relative(PUB, f)}: سكربت بلا src`);
      assert.equal(m[2].trim(), '', `${path.relative(PUB, f)}: سكربت مضمّن`);
    }
    assert.doesNotMatch(html, /\son[a-z]+=["']/i, `${path.relative(PUB, f)}: معالج حدث مضمّن`);
  }
});

test('لا أسماء متغيرات أسرار الخادم في ملفات المتصفح', () => {
  for (const f of files) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /(SESSION_SECRET|OTP_PEPPER|PAYMENT_WEBHOOK_SECRET|BACKUP_KEY|SMTP_URL)/, path.relative(PUB, f));
});
