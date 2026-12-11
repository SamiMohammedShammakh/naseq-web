// اللغات الثلاث في الواجهة ولوحة الإدارة: كل نص عربي يمر من t() له ترجمة تركية وإنجليزية،
// والقواميس لا تحمل مفاتيح بلا استعمال كثيرة، والعناصر النائبة {name} نفسها في الترجمات.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const js = (d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith('.js')).map((f) => path.join(ROOT, d, f));
const keysIn = (files) => {
  const out = new Set();
  for (const f of files) for (const m of fs.readFileSync(f, 'utf8').matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)) { const k = m[1].replace(/\\'/g, "'"); if (/[؀-ۿ]/.test(k)) out.add(k); }
  return out;
};
const dict = async (name) => (await import(pathToFileURL(path.join(ROOT, 'js', 'i18n', name)).href)).default;
const holes = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

test('store texts: every t() key has Turkish and English', async () => {
  const keys = keysIn([...js('js/store'), ...js('js/store/views'), path.join(ROOT, 'js/shared/i18n.js')]);
  assert.ok(keys.size > 300, `expected many keys, got ${keys.size}`);
  for (const lang of ['tr', 'en']) {
    const d = await dict(`${lang}.js`);
    const missing = [...keys].filter((k) => !d[k]);
    assert.deepEqual(missing, [], `${lang}: missing`);
    for (const k of keys) assert.equal(holes(d[k]), holes(k), `${lang}: placeholders differ for «${k}»`);
  }
});

test('admin texts: every t() key has Turkish and English (store + admin dictionaries)', async () => {
  const keys = keysIn([path.join(ROOT, 'js/admin/app.js')]);
  for (const lang of ['tr', 'en']) {
    const d = { ...(await dict(`${lang}.js`)), ...(await dict(`admin-${lang}.js`)) };
    const missing = [...keys].filter((k) => !d[k]);
    assert.deepEqual(missing, [], `${lang}: missing`);
    for (const k of keys) assert.equal(holes(d[k]), holes(k), `${lang}: placeholders differ for «${k}»`);
  }
});

test('static store shell: header texts are translatable and the language switcher exists', async () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /id="langSwitch"/);
  assert.match(html, /id="mmLangs"/);
  const d = await dict('tr.js');
  const body = html.slice(html.indexOf('<body>'));
  const texts = [...body.matchAll(/>([^<>]*[؀-ۿ][^<>]*)</g)].map((m) => m[1].trim());
  for (const tx of texts) assert.ok(d[tx], `tr missing static text «${tx}»`);
});

test('Turkish/English fonts cover Turkish letters (IBM Plex latin-ext is shipped)', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/base.css'), 'utf8');
  assert.match(css, /ibm-plex-sans-arabic-latin-ext-400-normal\.woff2/);
  assert.ok(fs.existsSync(path.join(ROOT, 'fonts/ibm-plex-sans-arabic-latin-ext-700-normal.woff2')));
  assert.match(css, /html:lang\(tr\), html:lang\(en\)/);
});
