<div dir="rtl">

# Nile Telecom — منصة اتصالات مسبقي الدفع

منصة كاملة لإدارة خطوط الاتصال مسبقي الدفع: بوابة عميل (رصيد محسوب، شراء باقات، شحن عبر NilePay، استهلاك، تذاكر) ولوحة إدارة معزولة، بجودة إنتاجية وفق حزمة البرومبت v3.3 في `docs/prompt/`.

[English guide below](#nile-telecom--prepaid-telecom-platform)

## المتطلبات

- Node.js LTS (تم التحقق من Active LTS من nodejs.org بتاريخ 2026-12-16: v26 Lithium هو Active LTS، وبيئة التطوير الحالية تعمل على v24 Krypton LTS، وكلاهما مدعوم في `engines >=24`)
- npm 10 أو أحدث
- لا حاجة لقاعدة بيانات خارجية: SQLite ملفات محلية وفق runbook

## التشغيل من صفر (Windows / VS Code أو أي نظام)

```bash
git clone https://github.com/Zack2244X/nilecom.git nile-telecom
cd nile-telecom
npm run setup
```

`npm run setup` ينفذ بالترتيب: `npm ci` في server و web و e2e، توليد عميل Prisma، تطبيق الـ Migration على قاعدة التطوير، بذر البيانات الواقعية، ثم بناء الواجهة وتنزيل متصفح Playwright للاختبارات.

### إعداد البيئة

انسخ `server/.env.example` إلى `server/.env` (سيناريو setup لا ينسخه تلقائيا عمدا: الأسرار لا ترفع للمستودع) واضبط:

- `DATABASE_URL="file:./dev.db?connection_limit=1"` (الافتراضي يطابق runbook)
- `JWT_ACCESS_SECRET=<سلسلة عشوائية طويلة>`
- `WEB_ORIGIN=http://localhost:5173`

### التشغيل

```bash
npm run dev        # السيرفر على 4000 + الواجهة على 5173 (Vite dev مع proxy للـ API)
```

افتح `http://localhost:5173`. بناء الإنتاج: `npm run build` ثم `npm start` يخدم الواجهة المبنية والـ API من منفذ 4000 واحد.

## حسابات التجربة (بيانات بذر اصطناعية بالكامل)

| الدور | البريد | كلمة المرور |
|---|---|---|
| أدمن (موظف) | `admin@niletelecom.example` | `Admin@12345` |
| عميل (أي عميل من الخمسين، القائمة في القاعدة) | `ahmed.mohamed.sabry1@example.com` | `Customer@12345` |

كروت NilePay (Sandbox معلن في صفحة الدفع، لا معاملات حقيقية):

| الكارت | السلوك |
|---|---|
| `4111 1111 1111 1111` | نجاح |
| `4000 0000 0000 0002` | رصيد غير كافٍ |
| `4000 0000 0000 9995` | فشل |
| `4000 0000 0000 3220` | معلق (تسوية بـ Settle) |

## الأوامر

| الأمر | الوظيفة |
|---|---|
| `npm run setup` | إعداد نظيف كامل من استنساخ جديد |
| `npm run dev` | تشغيل السيرفر والواجهة للتطوير |
| `npm run build` | بناء السيرفر والواجهة |
| `npm start` | تشغيل الإنتاج (API + الواجهة المبنية على 4000) |
| `npm run test` | اختبارات السيرفر (Vitest + Supertest): 54 اختبار |
| `npm run test:e2e` | اختبارات المتصفح (Playwright): 37 اختبار |
| `npm run test:all` | الاثنان معا |
| `npm run seed` | إعادة بذر قاعدة التطوير بالبيانات المعيارية |
| `npm run db:backup` | نسخة احتياطية إلى `server/backups/` مع الاحتفاظ بآخر 20 |
| `npm run consistency:check` | فاحص الاتساق B1-B8 وجودة البذر |
| `npm run views:check` | استعلامات العرض الـ 13 من الملف الأصلي |
| `npm run perf:baseline` | قياس p95 للنقاط الرئيسية |

## النسخ الاحتياطي والاستعادة

- `npm run db:backup` ينسخ القاعدة بعد `PRAGMA wal_checkpoint(TRUNCATE)` إلى `server/backups/db-YYYYMMDD-HHMMSS.db` ويحذف ما جاوز آخر 20 نسخة.
- أي Migration رسمية يسبقها نسخة احتياطية تلقائية ضمن السكريبت نفسه.
- الاستعادة: أوقف السيرفر، انسخ ملف النسخة إلى `server/prisma/dev.db` (بجانب `-wal` و `-shm` إذا وُجدت)، ثم `npm run consistency:check` للتحقق من B1-B8 على النسخة المستعادة (اختبرت فعليا بنجاح بتاريخ 2026-12-16).

## الجودة والقياس

- اختبارات API: `npm run test` (config + auth + قواعد B1-B8 + تكامل شامل). آخر نتيجة: 54/54.
- E2E والمصفوفة: `npm run test:e2e` (دخان + offline + مصفوفة 375/768/1440 × عربي/إنجليزي × داكن/فاتح). آخر نتيجة: 37/37.
- Lighthouse: النتائج والأوامر في `docs/quality/lighthouse.md` (login: أداء 95، وصول 100، أفضل ممارسات 96).
- p95: `docs/quality/perf-baseline.md` (أسوأ نقطة 34ms مقابل عتبة 300ms).
- سجل القرارات: `docs/decisions.md` (Append Only، من D-001 إلى D-022).

## بنية المستودع

```
server/          Express + TypeScript + Prisma (SQLite) على المنفذ 4000
  prisma/        السكيما (21 جدول) + Migration واحدة + بذر التطوير والاختبار
  src/           config, db, middleware, services (B1-B8), controllers, routes, openapi, scripts
  tests/         unit + integration (Vitest + Supertest)
web/             React 18 + Vite + TypeScript + Tailwind (نظام توكنات Royal Purple)
  src/           api (عميل typed)، i18n (ar/en RTL/LTR)، layouts، pages (portal/admin)
e2e/             Playwright: smoke + offline + matrix
docs/            الحزمة الموحدة، الملف الأصلي MySQL، القرارات، المصفوفة، الجودة، Postman، ERD
```

## توثيق الـ API

- OpenAPI متولد من تعريفات Zod: `GET /api/v1/docs` + واجهة عرض على `/api/v1/docs/ui`
- Postman Collection: `docs/postman/Nile Telecom.postman_collection.json`

## حدود معلنة

NilePay مزود Sandbox بالكامل. التبديل إلى MySQL وربط Paymob/Stripe ونشر خارجي متعدد المستخدمين قرارات معلقة موثقة في `docs/decisions.md` و 20-operations.md.

</div>

---

<a name="nile-telecom--prepaid-telecom-platform"></a>

# Nile Telecom — Prepaid Telecom Platform

A complete prepaid telecom platform: a customer portal (computed balance, plan purchases, NilePay recharges, usage, tickets) and a fully isolated admin dashboard, built to the v3.3 prompt package in `docs/prompt/`.

## Requirements

- Node.js LTS (verified against nodejs.org on 2026-12-16: v26 Lithium is Active LTS; the current dev environment runs v24 Krypton LTS, both satisfied by `engines >=24`)
- npm 10+
- No external database required: local SQLite files per the runbook

## From zero to running

```bash
git clone https://github.com/Zack2244X/nilecom.git nile-telecom
cd nile-telecom
npm run setup
cp server/.env.example server/.env   # then set JWT_ACCESS_SECRET
npm run dev
```

Open `http://localhost:5173`. Production build: `npm run build` then `npm start` serves the built app and the API from port 4000.

## Demo accounts (fully synthetic seed data)

| Role | Email | Password |
|---|---|---|
| Admin (employee) | `admin@niletelecom.example` | `Admin@12345` |
| Customer (any of the 50) | `ahmed.mohamed.sabry1@example.com` | `Customer@12345` |

NilePay sandbox test cards: `4111 1111 1111 1111` success, `4000 0000 0000 0002` insufficient funds, `4000 0000 0000 9995` failure, `4000 0000 0000 3220` pending (settle via the Settle button).

## Commands

| Command | Purpose |
|---|---|
| `npm run setup` | Clean setup from a fresh clone |
| `npm run dev` | Dev server (API 4000) + web (5173) |
| `npm run build` / `npm start` | Production build / serve |
| `npm run test` | Server tests (54) |
| `npm run test:e2e` | Browser tests (37) |
| `npm run test:all` | Both suites |
| `npm run seed` | Re-seed the dev database |
| `npm run db:backup` | Backup (keeps last 20) |
| `npm run consistency:check` | B1-B8 consistency checker |
| `npm run views:check` | The 13 original display queries |
| `npm run perf:baseline` | p95 baseline measurement |

## Quality records

- Server tests: 54/54 green. E2E + full matrix: 37/37 green.
- Lighthouse: performance 95 / accessibility 100 / best-practices 96 on /login (`docs/quality/lighthouse.md`).
- p95 worst endpoint: 34ms against a 300ms threshold (`docs/quality/perf-baseline.md`).
- Decisions log: `docs/decisions.md` (D-001..D-022, append-only).

## Known boundaries

NilePay is a fully sandboxed provider. MySQL migration, Paymob/Stripe integration and public multi-user deployment are documented pending decisions (`docs/decisions.md`, `20-operations.md`).
