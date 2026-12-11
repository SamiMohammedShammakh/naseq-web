// تحويل العرض التقريبي من الليرة (TRY) إلى عملة أخرى — نسخة طبق الأصل من server/lib/currency.js (convertMinor)
// ومختبرة بالمتجهات نفسها (web/tests/fixtures/currency-vectors.json). لا أعداد عشرية للمال: BigInt بالوحدة الصغرى.
export const BASE = 'TRY';
export const RATE_SCALE = 1_000_000; // سعر الصرف: ميكرو-ليرة لكل وحدة من العملة
export function convertMinor(minorTry, ratePerUnit, minorUnits = 2) {
  if (!Number.isSafeInteger(minorTry)) throw new TypeError('المبلغ يجب أن يكون عددًا صحيحًا بالقرش');
  if (!Number.isSafeInteger(ratePerUnit) || ratePerUnit <= 0) throw new TypeError('سعر الصرف غير صالح');
  const neg = minorTry < 0;
  let num = BigInt(Math.abs(minorTry)) * BigInt(RATE_SCALE);
  let den = BigInt(ratePerUnit);
  const shift = minorUnits - 2;
  if (shift > 0) num *= 10n ** BigInt(shift); else if (shift < 0) den *= 10n ** BigInt(-shift);
  const q = (num * 2n + den) / (den * 2n);
  const r = Number(q);
  return neg ? -r : r;
}
