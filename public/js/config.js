// إعداد الواجهة — يُولَّد هذا الملف وقت البناء على Netlify (web/scripts/build.mjs) من متغير API_BASE_URL.
// القيمة الفارغة = نفس النطاق: الخادم يخدم الواجهة محليًا، أو وكيل Netlify يمرّر /api و/media إلى الخادم.
export const API_BASE = '';
export const MEDIA_BASE = '';
