# نَسَق | NASEQ — واجهة المتجر ولوحة الإدارة (Web)

واجهة متجر **نَسَق** العربية (من اليمين لليسار) بثلاثة مشاهد تفاعلية: معرض ملابس حول عارض، ورف أحذية تحت الضوء مع عرض ثلاثي الأبعاد عند الطلب، وإكسسوارات يتغيّر فيها لون المشهد مع اللون المختار. معها لوحة إدارة كاملة بأدوار وصلاحيات. موقع ساكن بـ **JavaScript أصلي (ES Modules) بلا إطار ولا خطوة تجميع**، ينشر على **Netlify** ويتصل بخادم [naseq-backend](https://github.com/YOUR_GITHUB_USERNAME/naseq-backend).

**الرابط المنشور:** `https://NASEQ-SITE.netlify.app` ← ضعه هنا بعد النشر.

| الرئيسية | مشهد الملابس |
|---|---|
| ![](screenshots/web-01-home.png) | ![](screenshots/web-02-clothing-scene.png) |
| **مشهد الأحذية** | **صفحة المنتج** |
| ![](screenshots/web-03-shoes-scene.png) | ![](screenshots/web-04-product.png) |
| **إتمام الطلب** | **الجوال (390)** |
| ![](screenshots/web-05-checkout.png) | ![](screenshots/web-01-home-mobile.png) |

## اللغات
المتجر ولوحة الإدارة بثلاث لغات: **العربية** (من اليمين لليسار) و**Türkçe** و**English** (من اليسار لليمين). زر اللغة في الترويسة وقائمة الجوال، وفي لوحة الإدارة أسفل القائمة. الاختيار يُحفظ على الجهاز، والرابط `?lang=tr` يفرض لغة. التفاصيل في [`naseq-backend/docs/I18N.md`](https://github.com/YOUR_GITHUB_USERNAME/naseq-backend/blob/main/docs/I18N.md).

## التقنيات

| الجزء | الاختيار |
|---|---|
| اللغة | JavaScript (ES2022 Modules) + HTML + CSS، بلا مكتبات واجهة |
| التوجيه | موجّه صفحة واحدة (History API) مع روابط عميقة؛ Netlify يعيد كل المسارات إلى `index.html` |
| الصور | `<picture>` بصيغ AVIF/WebP، وتحميل كسول، وأبعاد محجوزة لمنع قفز التخطيط |
| ثلاثي الأبعاد | `model-viewer` (Google) يُحمَّل فقط عند الضغط على «استعراض ثلاثي الأبعاد» |
| الأمان | CSP بلا سكربتات مضمّنة، وترميز كل نص من الخادم (`esc()`)، وCSRF في الترويسة، وروابط صور `/media` فقط |
| الإعداد | `js/config.js` يُولَّد وقت البناء من `API_BASE_URL` |
| الاختبار | `node:test` لسكربت البناء + Playwright (Chrome) للمتصفح على 1366 و390 |

## التشغيل محليًا

يحتاج الخادم: شغّل [naseq-backend](https://github.com/YOUR_GITHUB_USERNAME/naseq-backend) أولًا.

**الطريقة 1 — الأسهل:** ضع المستودعين متجاورين، والخادم يخدم الواجهة بنفسه:
```
projects/
  naseq-backend/   ← npm install && npm run seed && npm start
  naseq-web/       ← هذا المستودع
```
افتح `http://localhost:3000` (المتجر) و`http://localhost:3000/admin/login` (الإدارة).

**الطريقة 2 — كما على Netlify** (نطاق منفصل + وكيل):
```bash
# في naseq-backend
ALLOWED_ORIGINS=http://localhost:8888 ADMIN_ORIGINS=http://localhost:8888 TRUST_PROXY=2 STATIC_DIR=none npm start
# في naseq-web
API_BASE_URL=http://127.0.0.1:3000 npm run build
npm run preview          # http://localhost:8888
```

## المتغيرات (`.env.example`)

| المتغير | القيمة |
|---|---|
| `API_BASE_URL` | عنوان الخادم، مثل `https://naseq-api.onrender.com` (إلزامي على Netlify، وhttps فقط) |
| `WEB_API_MODE` | `proxy` (افتراضي: Netlify يمرّر `/api` و`/media` إلى الخادم) أو `direct` |

## النشر على Netlify
الخطوات كاملة في [`docs/DEPLOY_WEB.md`](docs/DEPLOY_WEB.md). باختصار: اربط المستودع، وأضف `API_BASE_URL`، ثم انشر. إعدادات البناء في `netlify.toml`. وأضف رابط Netlify إلى `ALLOWED_ORIGINS` و`ADMIN_ORIGINS` في الخادم.

**لماذا وكيل؟** مع الوكيل يرى المتصفح نطاقًا واحدًا، فتبقى كوكيز الجلسة من الطرف الأول (`SameSite=Lax` للمتجر و`Strict` للإدارة)، ولا تتأثر بحظر كوكيز الطرف الثالث في Safari. التفاصيل والوضع البديل في الدليل.

## الحسابات التجريبية
| الحساب | البريد | كلمة المرور |
|---|---|---|
| المالك | `owner@naseq.demo` | `Naseq@Owner2026` (محليًا؛ النسخة المستضافة بكلمة خاصة) |
| موظف الطلبات | `staff@naseq.demo` | `Naseq@Staff2026` |
| عميل | `sara@example.com` | رمز في «صندوق بريد العرض» |

## الأوامر
| الأمر | الوظيفة |
|---|---|
| `npm run build` | `public/` ← `dist/` مع `config.js` و`_redirects` و`_headers` |
| `npm run preview` | معاينة محلية تحاكي Netlify (المنفذ 8888) |
| `npm test` | اختبارات سكربت البناء |
| `npm run e2e` | فحص المتصفح (Playwright + Chrome): 5 صفحات بلا أخطاء console، ورحلة شراء، ودخول الإدارة، ولقطات في `screenshots/` |

## الهيكل
```
public/
  index.html            المتجر
  admin/index.html      لوحة الإدارة
  js/config.js          عنوان الخادم (يُولَّد وقت البناء)
  js/store/             core.js (الاتصال والسلة والترميز)، app.js (الموجّه)، views/ (المشاهد، المنتج، الدفع، الحساب)
  js/admin/app.js       لوحة الإدارة
  css/ fonts/ brand/ vendor/
scripts/                build.mjs، preview.mjs، e2e.py
tests/                  build.test.mjs
netlify.toml
screenshots/            لقطات الشاشة (كمبيوتر 1366 + جوال 390)
```

## الترخيص
جميع الحقوق محفوظة: راجع [`LICENSE`](LICENSE). الخطوط (Tajawal وIBM Plex Sans Arabic) بترخيص SIL OFL 1.1، و`model-viewer` بترخيص Apache-2.0.
