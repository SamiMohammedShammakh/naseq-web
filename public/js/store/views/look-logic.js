// نَسَق — منطق «أكمل الإطلالة»: اختيار قطع من أقسام أخرى تنسجم لونيًا مع القطعة الحالية.
// ملف نقي بلا اعتماد على المتصفح (يُختبر في Node). الانسجام قاعدة بسيطة قابلة للتفسير: ألوان محايدة وترابية تناسب الجميع.

export const CATEGORY_ORDER = {
  clothing: ['shoes', 'accessories'],
  shoes: ['clothing', 'accessories'],
  accessories: ['clothing', 'shoes'],
};

export function hexToHsl(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  let h = 0, s = 0;
  if (d) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / d) % 6; else if (max === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return { h, s, l };
}

// محايد: أسود/أبيض/رمادي/عاجي. ترابي: بني/جملي/كونياك/رملي. غير ذلك: ملوّن (زيتوني، كحلي، عنابي…)
export function family(hex) {
  const c = hexToHsl(hex);
  if (!c) return 'unknown';
  if (c.s < 0.1 || c.l < 0.09 || c.l > 0.9) return 'neutral'; // الزيتوني الباهت (~13%) لون وليس رمادي
  if (c.h >= 15 && c.h <= 48 && c.s < 0.75) return 'earth';
  return 'color';
}

const hueGap = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

// درجة 0..3 (الأعلى أنسب)
export function harmony(hexA, hexB) {
  const fa = family(hexA), fb = family(hexB);
  if (fa === 'unknown' || fb === 'unknown') return 1;
  if (fa === 'neutral' && fb === 'neutral') return 3;
  if (fa === 'neutral' || fb === 'neutral') return 2.5;         // المحايد يناسب كل شيء
  if (fa === 'earth' && fb === 'earth') return 2.5;
  const ca = hexToHsl(hexA), cb = hexToHsl(hexB);
  if (fa === 'color' && fb === 'color') return hueGap(ca.h, cb.h) <= 30 ? 2 : 0.5; // لونان قويان مختلفان: ضعيف
  return 2;                                                      // ترابي مع ملوّن (جملي مع زيتوني أو كحلي): مقبول
}

// من منتج مرشّح: أفضل لون متوفر مقابل لون مرجعي. يعيد { color, score } أو null إن لم يتوفر لون.
export function bestColor(candidate, refHex) {
  const colors = (candidate.colors || []).filter((c) => c.in_stock !== false);
  if (!colors.length) return null;
  let best = null;
  for (const c of colors) {
    const score = harmony(refHex, c.hex);
    if (!best || score > best.score) best = { color: c, score };
  }
  return best;
}

// يختار منتجًا واحدًا لكل قسم مطلوب (بالترتيب): الأعلى انسجامًا، وعند التساوي المميّز ثم الأقل سعرًا لثباتٍ في النتيجة.
export function pickLook(product, refHex, items) {
  const order = CATEGORY_ORDER[product.category] || [];
  const picks = [];
  for (const cat of order) {
    let best = null;
    for (const it of items) {
      if (it.id === product.id || it.category !== cat || !it.in_stock || it.status === 'draft') continue;
      const bc = bestColor(it, refHex);
      if (!bc) continue;
      const rank = [bc.score, it.featured ? 1 : 0, -(bc.color.price ?? it.price)];
      if (!best || rank[0] > best.rank[0] || (rank[0] === best.rank[0] && (rank[1] > best.rank[1] || (rank[1] === best.rank[1] && rank[2] > best.rank[2])))) best = { item: it, color: bc.color, score: bc.score, rank };
    }
    if (best) picks.push({ item: best.item, color: best.color, score: best.score });
  }
  return picks;
}

// مجموع بأصغر وحدة (أعداد صحيحة): لا floats للمال
export const lookTotal = (lines) => lines.reduce((s, l) => s + (Number.isInteger(l.price) ? l.price : 0), 0);
