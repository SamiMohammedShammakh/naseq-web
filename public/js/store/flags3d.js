// نَسَق — مفتاح الحركات ثلاثية الأبعاد. ملف صغير يُحمَّل مع الصفحة الأولى فقط ليقرّر هل تعمل طبقة العمق:
// تُعطَّل عند «تقليل الحركة» في النظام، أو باختيار الزائر من التذييل، أو على الأجهزة الضعيفة، أو عند هبوط الإطارات.
// النتيجة: خاصية data-3d="on|off" على <html>. كل قواعد depth3d.css مشروطة بـ on، فالإيقاف يعيد الواجهة لشكلها السابق تمامًا.
const KEY = 'naseq_3d';
const html = document.documentElement;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = {
  get() { try { return localStorage.getItem(KEY); } catch { return null; } },
  set(v) { try { localStorage.setItem(KEY, v); } catch { /* التخزين غير متاح: يبقى الاختيار للجلسة فقط */ } },
};
const weakDevice = () => (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2);

export function compute() {
  if (reduced()) return false;
  const q = new URLSearchParams(location.search).get('3d'); // ?3d=off أو ?3d=on يُحفظ كاختيار
  if (q === 'off' || q === 'on') store.set(q);
  const s = store.get();
  if (s === 'off') return false;
  if (s === 'on') return true;
  return !weakDevice();
}
function paint(on) {
  html.setAttribute('data-3d', on ? 'on' : 'off');
  document.querySelectorAll('#m3dToggle').forEach((b) => b.setAttribute('aria-pressed', String(on)));
}
export function apply() { const on = compute(); paint(on); return on; }
// الزائر الذي شغّلها بنفسه (من التذييل أو ?3d=on) لا يُطفئها الحارس التلقائي: اختياره الصريح أقوى
export function forced() { return store.get() === 'on'; }
export function isOn() { return html.getAttribute('data-3d') === 'on'; }
export function toggle() { const next = !isOn(); store.set(next ? 'on' : 'off'); paint(next && !reduced()); return isOn(); }
// هبوط الإطارات: يوقف الطبقة لهذه الجلسة فقط (لا يغيّر اختيار الزائر المحفوظ)
export function sessionOff() { paint(false); }
export function syncToggle() { paint(isOn()); }
