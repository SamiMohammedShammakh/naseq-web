// منطق «أكمل الإطلالة»: تصنيف الألوان، الانسجام، اختيار قطعة لكل قسم بثبات، ومجموع بأعداد صحيحة.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const D = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const L = await import(path.join(path.resolve(D, '..'), 'public/js/store/views/look-logic.js').replace(/\\/g, '/')).catch(() => import(path.join(D, 'public/js/store/views/look-logic.js').replace(/\\/g, '/')));

const BLACK = '#1a1a1a', IVORY = '#f4efe7', GREY = '#8a8a8a', CAMEL = '#b08a5e', COGNAC = '#9a5530', BROWN = '#5a3a28', OLIVE = '#545b46', NAVY = '#1f2a44', BURGUNDY = '#6b2f3a', SKY = '#9db8d6';

test('family: المحايد والترابي والملوّن', () => {
  for (const c of [BLACK, IVORY, GREY]) assert.equal(L.family(c), 'neutral', c);
  for (const c of [CAMEL, COGNAC, BROWN]) assert.equal(L.family(c), 'earth', c);
  for (const c of [OLIVE, NAVY, BURGUNDY, SKY]) assert.equal(L.family(c), 'color', c);
  assert.equal(L.family('nope'), 'unknown');
  assert.equal(L.family(null), 'unknown');
});

test('harmony: المحايد يناسب الجميع، والترابيان معًا جيدان، ولونان قويان مختلفان ضعيفان', () => {
  assert.ok(L.harmony(BLACK, IVORY) > L.harmony(BLACK, BURGUNDY) - 0.01);
  assert.equal(L.harmony(IVORY, OLIVE), 2.5);
  assert.equal(L.harmony(CAMEL, COGNAC), 2.5);
  assert.ok(L.harmony(OLIVE, BURGUNDY) < L.harmony(OLIVE, IVORY));
  assert.ok(L.harmony(NAVY, BURGUNDY) < 1);
  assert.equal(L.harmony(BURGUNDY, '#6b2f3a'), 2); // اللون نفسه من الفئة الملوّنة
  assert.equal(L.harmony('x', IVORY), 1); // مجهول: درجة محايدة منخفضة
  assert.equal(L.harmony(IVORY, CAMEL), L.harmony(CAMEL, IVORY)); // متماثلة
});

const prod = (id, category, colors, extra = {}) => ({ id, slug: 's' + id, name: 'p' + id, category, price: 100000, in_stock: true, status: 'published', colors: colors.map((h, i) => ({ id: id * 10 + i, hex: h, in_stock: true })), ...extra });

test('pickLook: قطعة لكل قسم آخر بالترتيب، من غير القسم نفسه ولا القطعة نفسها', () => {
  const me = prod(1, 'shoes', [CAMEL]);
  const items = [me, prod(2, 'shoes', [BLACK]), prod(3, 'clothing', [IVORY]), prod(4, 'accessories', [COGNAC])];
  const picks = L.pickLook(me, CAMEL, items);
  assert.deepEqual(picks.map((p) => p.item.category), ['clothing', 'accessories']);
  assert.deepEqual(picks.map((p) => p.item.id), [3, 4]);
});

test('pickLook: الأعلى انسجامًا يفوز، ويختار اللون الأنسب داخل المنتج', () => {
  const me = prod(1, 'clothing', [OLIVE]);
  const items = [me, prod(2, 'shoes', [BURGUNDY]), prod(3, 'shoes', [BLACK, BURGUNDY]), prod(4, 'accessories', [BURGUNDY, COGNAC])];
  const picks = L.pickLook(me, OLIVE, items);
  assert.equal(picks[0].item.id, 3);
  assert.equal(picks[0].color.hex, BLACK); // لونه المحايد لا العنابي
  assert.equal(picks[1].item.id, 4);
  assert.equal(picks[1].color.hex, COGNAC); // الترابي أنسب مع الزيتوني من العنابي
});

test('pickLook: يتجاهل غير المتوفر والمسودات والألوان النافدة، ولا يخترع قطعة', () => {
  const me = prod(1, 'accessories', [COGNAC]);
  const items = [me,
    prod(2, 'clothing', [IVORY], { in_stock: false }),
    prod(3, 'clothing', [IVORY], { status: 'draft' }),
    prod(4, 'clothing', [BLACK]),
    { ...prod(5, 'shoes', [IVORY]), colors: [{ id: 50, hex: IVORY, in_stock: false }] }];
  const picks = L.pickLook(me, COGNAC, items);
  assert.deepEqual(picks.map((p) => p.item.id), [4]); // لا أحذية متاحة ← قطعة واحدة فقط
  assert.deepEqual(L.pickLook(me, COGNAC, []), []);
});

test('pickLook: ثابت (نفس المدخلات ← نفس النتيجة) وعند التساوي المميّز ثم الأرخص', () => {
  const me = prod(1, 'clothing', [BLACK]);
  const a = prod(2, 'shoes', [IVORY], { price: 500000 }), b = prod(3, 'shoes', [IVORY], { price: 300000 }), f = prod(4, 'shoes', [IVORY], { price: 900000, featured: true });
  assert.equal(L.pickLook(me, BLACK, [me, a, b]).at(0).item.id, 3); // الأرخص
  assert.equal(L.pickLook(me, BLACK, [me, a, b, f]).at(0).item.id, 4); // المميّز
  const x = JSON.stringify(L.pickLook(me, BLACK, [me, a, b, f])), y = JSON.stringify(L.pickLook(me, BLACK, [f, b, a, me]));
  assert.equal(x, y, 'ترتيب القائمة لا يغيّر النتيجة');
});

test('lookTotal: أعداد صحيحة بأصغر وحدة، ويتجاهل القيم غير الصحيحة', () => {
  assert.equal(L.lookTotal([{ price: 479900 }, { price: 89990 }, { price: 289900 }]), 859790);
  assert.equal(L.lookTotal([{ price: 10 }, { price: 0.1 }, { price: NaN }, {}]), 10);
  assert.equal(L.lookTotal([]), 0);
});
