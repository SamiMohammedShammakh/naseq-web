// الواجهة المنشورة لا تعرض كلمات مرور حسابات العرض: تبقى في README فقط.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEMO_PASSWORDS = /Naseq@(Owner|Staff|Catalog)\d{4}/;

function* files(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* files(p);
    else if (/\.(js|mjs|html|css|json|txt)$/.test(e.name) || e.name.startsWith('_')) yield p;
  }
}

test('ملفات الواجهة المنشورة (dist) خالية من كلمات مرور حسابات العرض', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'naseq-web-'));
  const r = spawnSync(process.execPath, ['scripts/build.mjs'], { cwd: WEB, env: { PATH: process.env.PATH, WEB_OUT_DIR: out, NETLIFY: 'true', API_BASE_URL: 'https://naseq-api.onrender.com' }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const hits = [...files(out)].filter((f) => DEMO_PASSWORDS.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(out, f));
  assert.deepEqual(hits, [], `كلمات مرور العرض ظاهرة في: ${hits.join('، ')}`);
});
