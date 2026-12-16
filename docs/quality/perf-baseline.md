# خط أساس زمن الاستجابة p95 — قياس 2026-12-16

- البيئة: تشغيل محلي، SQLite على بيانات البذر المعيارية (50 عميل، 70 خط، 2,155 معاملة، 40,412 سجل استهلاك)، 40 تكرارًا لكل نقطة.
- العتبة المستهدفة: p95 أقل من 300ms وفق 20-operations.md.

| Endpoint | p50 | p95 | max |
|---|---|---|---|
| GET /api/v1/plans | 1ms | 2ms | 3ms |
| GET /api/v1/me/lines | 2ms | 3ms | 5ms |
| GET /api/v1/me/lines/:id/balance | 2ms | 3ms | 5ms |
| GET /api/v1/me/transactions?limit=20 | 3ms | 4ms | 6ms |
| GET /api/v1/me/usage?limit=20 | 3ms | 4ms | 6ms |
| GET /api/v1/me/subscriptions?limit=20 | 28ms | 31ms | 31ms |
| GET /api/v1/admin/reports/dashboard | 5ms | 6ms | 9ms |
| GET /api/v1/admin/reports/insights | 1ms | 17ms | 31ms |
| GET /api/v1/admin/transactions?limit=20 | 1ms | 1ms | 5ms |

**النتيجة: أسوأ p95 = 31ms، تحت العتبة بهامش واسع.** أعلى نقطة هي /me/subscriptions لأنها تحسب المتبقي لكل حصة ببذر حي (B8)، وبقيت أقل من عُشر العتبة. يعاد القياس بعد المرحلة 6 وتوثيق أي تحسين قبل/بعد هنا.
