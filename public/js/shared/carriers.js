// شركات الشحن التركية المعتمدة في نسخة العرض — المصدر الواحد لقائمة الإدارة ورابط التتبع في صفحة الطلب.
// الحقل في الخادم يبقى نصًا حرًا (60 حرفًا)؛ القائمة اقتراحات، وأي اسم آخر يُقبل ويُعرض بلا رابط.
// قوالب روابط التتبع عامة لصفحات التتبع الرسمية؛ راجعها مع عقد الشحن الفعلي قبل الإطلاق.
export const CARRIERS = [
  { code: 'yurtici', name: 'Yurtiçi Kargo', track: 'https://www.yurticikargo.com/tr/online-servisler/gonderi-sorgula?code={tracking}' },
  { code: 'aras', name: 'Aras Kargo', track: 'https://kargotakip.araskargo.com.tr/mainpage.aspx?code={tracking}' },
  { code: 'mng', name: 'MNG Kargo', track: 'https://www.mngkargo.com.tr/gonderi-takip/?takipNo={tracking}' },
  { code: 'ptt', name: 'PTT Kargo', track: 'https://gonderitakip.ptt.gov.tr/Track/Verify?q={tracking}' },
  { code: 'hepsijet', name: 'HepsiJet', track: 'https://www.hepsijet.com/gonderi-takibi/{tracking}' },
];
const norm = (s) => String(s || '').toLocaleLowerCase('tr').replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
/** رابط التتبع إن كانت الشركة من القائمة، وإلا '' (الرقم يُرمَّز فلا يمكن حقن مسار أو معامل آخر) */
export function trackingUrl(carrier, tracking) {
  const c = CARRIERS.find((x) => norm(carrier).startsWith(norm(x.name)));
  if (!c || !tracking) return '';
  return c.track.replace('{tracking}', encodeURIComponent(String(tracking).trim()));
}
