# MindSpark — Security, Privacy & Production Operations Runbook

## 1. Child Privacy & Compliance Control Matrix

> **Legal Review Notice:** Technical controls below are designed to support **Malaysia Personal Data Protection Act (PDPA 2010 / 2024 Amendments)** and applicable child-data principles (COPPA / GDPR-K where relevant). Legal compliance requires formal review and sign-off by USM / PPDK legal counsel and centre governance prior to production enrolment.

| Control Area | Implemented Technical Control | Code / Schema Reference |
| --- | --- | --- |
| **Data Minimization** | `Student` intentionally has **no** email, password, or full date-of-birth columns; uses age bands (`ageGroup`) and developmental tiers (`KINDERGARTEN` / `PRIMARY` / `TEEN`). | `server/prisma/schema.prisma` (`Student`), `students.routes.ts` (`.strict()` Zod schema) |
| **Zero Ads / Third-Party Trackers** | No advertising SDKs, third-party analytics, or behavioral tracking scripts are installed. All telemetry is strictly first-party product telemetry. | `client/package.json`, `server/src/app.ts` (Helmet CSP) |
| **PII Segregation in Telemetry** | `LearningEvent` stores pseudonymous IDs (`studentId`, `deviceId`) and structured interaction events (`card_shown`, `attempt_correct`, etc.) with `activeSensorySnapshotJson` — never raw child names or free-text clinical notes. | `server/src/data/repositories/telemetry.repositories.ts` |
| **Access Control & Record Isolation** | Server-side RBAC (`ADMIN` / `EDUCATOR`) plus record-level `EducatorStudentAccess` verification on every student, assignment, session, telemetry, command, asset, and report route. | `server/src/infra/authorization/index.ts`, all `server/src/api/*.routes.ts` |
| **Database Defense-in-Depth (RLS)** | Every table in `public` (33 application tables + `_prisma_migrations`) has `ENABLE ROW LEVEL SECURITY` and `REVOKE ALL` from `anon` and `authenticated` roles. Note: Privileged Prisma server connections bypass RLS by design, so API-layer authorization remains mandatory. | `server/prisma/migrations/20261227000001_production_rls/migration.sql`, `server/prisma/supabase-rls.sql` |
| **Private Media & Short-Lived Signed URLs** | Custom photos, teacher voiceovers, and AAC symbols are stored privately, validated for MIME/size/SVG script safety, served with `Cache-Control: private, no-store`, and gated by HMAC-signed JWTs (`ASSET_URL_TTL_SECONDS`, default 300s, max 900s). | `server/src/service/curriculum_service/index.ts`, `server/src/infra/authentication/index.ts` |
| **Field-Level Envelope Encryption** | Optional AES-256-GCM encryption (`enc:v1:<iv>:<tag>:<ct>`) with key rotation (`FIELD_ENCRYPTION_KEY` + `FIELD_ENCRYPTION_PREVIOUS_KEYS`). Explicitly reports `isEnabled() === false` when unconfigured — never claims encryption without a live key. | `server/src/infra/security/encryption.ts` |
| **Audit Logging** | All sensitive reads, tier overrides, sensory locks/overrides, classroom commands, asset uploads/accesses, and PDF exports are recorded in `AuditLog`, `StudentTierAudit`, and `SensoryProfileAudit`. | `server/src/infra/logging_audit/index.ts`, `server/src/data/repositories/classroom.repositories.ts` |
| **Shared Device Isolation** | Switching accounts or logging out purges cached learner profiles/preferences/assignments/checkpoints from IndexedDB while keeping unsynced outbox items partitioned by `accountId`. | `client/src/data/local_cache/index.ts`, `client/src/service/sync_manager/index.ts` |

---

## 2. Shared Rate Limiting & Vercel Firewall WAF Rules

Express includes bounded in-memory sliding-window rate limiters with `Retry-After` headers on:
- `POST /api/auth/login` (`LOGIN_RATE_LIMIT_MAX`, default 20/min/IP)
- `POST /api/auth/forgot-password` (`RECOVERY_RATE_LIMIT_MAX`, default 5/min/IP)
- `GET /api/search` (`SEARCH_RATE_LIMIT_MAX`, default 60/min/user)
- `POST /api/telemetry/events/batch` (`TELEMETRY_RATE_LIMIT_MAX`, default 180/min/user)
- `POST /api/curriculum/assets` (`UPLOAD_RATE_LIMIT_MAX`, default 30/min/user)
- `GET /api/progress/*pdf` & `GET /api/analytics/*pdf` (`PDF_RATE_LIMIT_MAX`, default 20/min/user)

Because Vercel Functions scale horizontally across ephemeral instances, configure **Vercel Firewall WAF Rate Limiting** in production:
- `/api/auth/login` and `/api/auth/forgot-password`: 60 requests / 5 min per IP (sized to avoid blocking shared school NAT Wi-Fi while mitigating brute force).
- `/api/telemetry/events/batch`: 600 requests / min per IP (accommodating 50+ classroom tablets behind a single school NAT).
- `/api/analytics/*pdf` & `/api/progress/*pdf`: 60 requests / min per IP.

---

## 3. Database Migration, Backfill & Rollback / Forward-Recovery Procedure

### 3.1 Additive Migrations Included

1. `20261227000000_production_upgrade` — Adds nullable/defaulted columns on `Student`, `Preference`, `Activity`, `Session`, `Response` and creates 17 normalized tables with composite indexes.
2. `20261227000001_production_rls` — Enables RLS on all 17 new tables and revokes `anon`/`authenticated` Data API privileges.

### 3.2 Production Upgrade Sequence

```bash
# 1. Verify Prisma schema & generate client
npm exec --workspace=server -- prisma validate
npm run db:generate

# 2. Apply additive PostgreSQL migrations (uses DIRECT_URL)
npm run db:migrate:deploy

# 3. Preview data backfill & row-count reconciliation without mutating rows
npm exec --workspace=server -- tsx scripts/backfill-production-upgrade.ts --dry-run

# 4. Execute additive backfill (tiers, sensoryConfigJson v1, response assistanceType, catalogs)
npm exec --workspace=server -- tsx scripts/backfill-production-upgrade.ts

# 5. Verify RLS status in Supabase SQL Editor (all rows must show rowsecurity = true)
# SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;
```

### 3.3 Rollback / Forward-Recovery Guidance

- Because migrations are **strictly additive** (legacy `Preference` booleans, `Student.ageGroup`, and `Activity.questionsJson` remain intact and synchronized), rolling back the application deployment to the previous Vercel release is immediately safe without dropping tables or losing data.
- Never run `prisma db push` or destructive `DROP TABLE` against production. If a backfill discrepancy occurs, re-run `backfill-production-upgrade.ts --dry-run` to inspect counts and fix forward.

### 3.4 Field Encryption Key Rotation

1. Generate a new 32-byte base64 key: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
2. Move the old key into `FIELD_ENCRYPTION_PREVIOUS_KEYS` (comma-separated) and set the new key in `FIELD_ENCRYPTION_KEY`.
3. Redeploy so new writes encrypt under the new key while historical ciphertext decrypts seamlessly via previous keys.
4. After re-encrypting historical rows offline/via maintenance script, remove retired keys from `FIELD_ENCRYPTION_PREVIOUS_KEYS`.
