# مصفوفة الصلاحيات — Nile Telecom

> تتحدث مع كل endpoint جديد (10-technical.md قسم 9). الأدوار: ADMIN و CUSTOMER وغير مسجل. الحماية الحقيقية في السيرفر، وحرس الواجهة للتجربة فقط.
> عزل الكائنات: كل استعلام خدمة يفلتر بمعرف المالك داخل شرط الاستعلام نفسه، والكائن غير المملوك يرد 404 بلا تمييز.

## المصادقة (/api/v1/auth)

| Endpoint | غير مسجل | CUSTOMER | ADMIN | ملاحظات |
|---|---|---|---|---|
| POST /auth/login | 200/401/422/429 | 200 | 200 | Rate Limit + تأخير تدريجي + قفل مؤقت |
| POST /auth/refresh | 200/401/403 | 200 | 200 | CSRF + Origin + دوران + اكتشاف إعادة الاستخدام |
| POST /auth/logout | 200 | 200 | 200 | CSRF، إبطال فوري |
| GET /auth/me | 401 | 200 | 200 | |

## البوابة العامة (/api/v1)

| Endpoint | غير مسجل | CUSTOMER | ADMIN |
|---|---|---|---|
| GET /plans | 200 | 200 | 200 |
| GET /plans/:id | 200 | 200 | 200 |

## مسارات العميل (/api/v1/me, /wallet, /payments, /usage, /tickets, /subscriptions, /transactions)

| Endpoint | غير مسجل | CUSTOMER (مالك) | CUSTOMER (غير مالك) | ADMIN |
|---|---|---|---|---|
| GET /me/lines | 401 | 200 خطوطه فقط | 401 (لا ترى إلا ملكه) | 200 (كل الخطوط عبر /admin) |
| GET /wallet/lines/:id/balance | 401 | 200 (خطه) | 404 NOT_FOUND | 200 |
| GET /me/transactions | 401 | 200 (معاملاته فقط) | 401 | 403 (استخدم /admin) |
| GET /me/subscriptions | 401 | 200 | 401 | 403 |
| GET /me/usage | 401 | 200 | 401 | 403 |
| GET /me/tickets | 401 | 200 | 401 | 403 |
| POST /tickets | 401 | 200 (على خطه) | 401 | 403 (التذاكر للعملاء) |
| POST /subscriptions/purchase | 401 | 200 (خطه، Idempotent) | 404 | 403 |
| POST /payments (NilePay) | 401 | 200 (خطه، Idempotent) | 404 | 403 |
| POST /payments/:id/complete / cancel | 401 | 200 (عملية خطه) | 404 | 403 |
| GET /payments/:id | 401 | 200 (خطه) | 404 | 200 |
| POST /usage/events (محاكاة) | 401 | 200 (خطه) | 404 | 200 |

## مسارات الإدارة (/api/v1/admin) — تشترط ADMIN بالقوة

| Endpoint | غير مسجل | CUSTOMER | ADMIN |
|---|---|---|---|
| GET /admin/customers, /admin/customers/:id | 401 | 403 | 200 |
| GET /admin/lines, /admin/numbers, /admin/sims | 401 | 403 | 200 |
| POST /admin/lines/:id/assign-number / assign-sim | 401 | 403 | 200 (B3، تعارض = 409) |
| GET /admin/plans, POST /admin/plans, POST /admin/plans/:id/price-change | 401 | 403 | 200 (B5/B6) |
| GET /admin/transactions | 401 | 403 | 200 |
| POST /admin/transactions/:id/reverse | 401 | 403 | 200 (استرداد موثق في Audit) |
| GET /admin/subscriptions | 401 | 403 | 200 |
| GET /admin/tickets, PATCH /admin/tickets/:id (إسناد/تحديث) | 401 | 403 | 200 |
| GET /admin/reports/dashboard, /admin/reports/insights | 401 | 403 | 200 |
| GET /admin/audit-logs | 401 | 403 | 200 |

## أحداث Audit_Logs الأمنية

| الحدث | متى |
|---|---|
| AUTH_LOGIN | دخول ناجح |
| AUTH_ACCOUNT_LOCKED | 10 فشل متتال ل نفس (بريد، IP) |
| AUTH_TOKEN_REUSE_DENIED | استخدام Refresh مستهلك → إبطال السلسلة |
| AUTH_SESSION_CAPPED | تجاوز سقف 5 جلسات → إبطال الأقدم |
| AUTH_CSRF_FAILURE | فشل توكن CSRF أو عدم تطابق الأصل |
| AUTH_LOGOUT | خروج بإبطال فوري |
| TRANSACTION_REVERSED | استرداد إداري |
| ADMIN_PLAN_PRICE_CHANGE | تغيير سعر باقة (صف جديد وفق B6) |
