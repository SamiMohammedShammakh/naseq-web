// الدالة المشتركة للعرض في الواجهة (public/js/shared/currency.js): نفس المتجهات مع الخادم والتطبيق.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = [path.join(WEB, 'public'), path.join(WEB, '..', 'public')].find((d) => fs.existsSync(path.join(d, 'js', 'shared', 'currency.js')));
const { convertMinor } = await import(pathToFileURL(path.join(SRC, 'js', 'shared', 'currency.js')).href);
const { cases } = JSON.parse(fs.readFileSync(new URL('./fixtures/currency-vectors.json', import.meta.url), 'utf8'));

test('convertMinor في الواجهة = الخادم (المتجهات المشتركة)', () => {
  for (const c of cases) assert.equal(convertMinor(c.minor_try, c.rate), c.expected, c.name);
});
test('لا أعداد عشرية للمال ولا أسعار غير موجبة', () => {
  assert.throws(() => convertMinor(1.5, 42500000));
  assert.throws(() => convertMinor(100, 0));
  assert.throws(() => convertMinor(100, 1.5));
});
test('الواجهة لا تحوّل الأسعار بحساب خاص بها خارج الدالة المشتركة', () => {
  const core = fs.readFileSync(path.join(SRC, 'js', 'store', 'core.js'), 'utf8');
  assert.match(core, /import \{ convertMinor \} from '\.\.\/shared\/currency\.js'/);
  for (const f of ['views/browse.js', 'views/product.js', 'views/scenes.js', 'views/checkout.js', 'ui.js']) {
    const src = fs.readFileSync(path.join(SRC, 'js', 'store', f), 'utf8');
    assert.doesNotMatch(src, /\brate\s*[*/]|\/\s*rate\b|exchange/i, `${f} يحسب سعر صرف بنفسه`);
  }
});
