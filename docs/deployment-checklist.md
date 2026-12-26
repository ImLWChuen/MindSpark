# MindSpark — Supabase & Vercel Production Deployment Checklist

This runbook covers deploying **MindSpark (PPDK Digital Learning Platform)** to **Vercel** backed by **Supabase PostgreSQL**.

---

## 1. Create & Configure Supabase Project

1. Create a new Supabase project in the region closest to users (recommended: **ap-southeast-1 — Singapore** for USM / Malaysia).
2. Open **Project Settings → Database → Connection string** and copy BOTH connection strings:
   - **Transaction Pooler (Supavisor, port `6543`)** → use for `DATABASE_URL` in Vercel:
     ```text
     postgresql://postgres.<project-ref>:<password>@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1&sslmode=require
     ```
   - **Session / Direct Connection (port `5432`)** → use for `DIRECT_URL` (Prisma migrations only):
     ```text
     postgresql://postgres.<project-ref>:<password>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?sslmode=require
     ```
3. **TLS/SSL:** Always keep `sslmode=require` on both URLs so connections to Supabase are encrypted in transit.

---

## 2. Run Migrations, Optional SQLite Import, Production Bootstrap & RLS Verification

Run these commands once from your local machine (or CI deploy step) with `DATABASE_URL` and `DIRECT_URL` pointed at Supabase:

```bash
# 1. Validate schema & generate Prisma client
npm run db:generate

# 2. Apply PostgreSQL migrations (includes 20261225000001_enable_rls!)
npm run db:migrate:deploy
```

### Optional: Migrate Existing Local SQLite Data (`server/prisma/dev.db`) — Run BEFORE Bootstrap

If you want to carry over existing records from `server/prisma/dev.db`, run this **immediately after `db:migrate:deploy` against the empty, unseeded PostgreSQL database** (before running `db:bootstrap:prod`) so parent user/activity IDs match all copied foreign keys:

```bash
# Preview source counts without modifying Supabase:
npm run db:migrate:sqlite -- --dry-run

# Execute atomic copy into the freshly migrated Supabase database and verify 100% parity:
npm run db:migrate:sqlite -- --sqlite prisma/dev.db
```

### Bootstrap Production (Operator-Supplied Admin Credentials Only)

> **Security Requirement:** Never run `npm run db:seed` against production. `db:seed` is strictly for local development and automated tests (`NODE_ENV=production` is blocked by default) because it creates fixed-password demo accounts (`admin123`, `educator123`, `123456`).

Run the production bootstrap instead — it seeds only the 6 predefined PPDK activities (without modifying existing rows) and creates the initial Centre Administrator from operator-supplied credentials:

```bash
# Supply a strong, unique password (>= 12 chars) for your production Centre Administrator:
BOOTSTRAP_ADMIN_EMAIL="admin@your-centre.org" \
BOOTSTRAP_ADMIN_PASSWORD="<strong-unique-password-min-12-chars>" \
BOOTSTRAP_ADMIN_NAME="PPDK Centre Administrator" \
npm run db:bootstrap:prod
```

_(If you already imported an active `APPROVED` administrator from SQLite, you can omit `BOOTSTRAP_ADMIN_*` and `npm run db:bootstrap:prod` will verify the 6 predefined activities without creating another admin.)_

### Verify Supabase Row Level Security (RLS)

Migration `20261225000001_enable_rls` (and standalone `server/prisma/supabase-rls.sql`) enables RLS on every `public` table and revokes `anon`/`authenticated` Data API table privileges. Verify in **Supabase Dashboard → SQL Editor**:

```sql
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;
```

Every application table (`User`, `AuthIdentity`, `PasswordResetToken`, `Student`, `Preference`, `EducatorStudentAccess`, `Activity`, `Assignment`, `Session`, `Attempt`, `Response`, `RewardTransaction`, `EducatorNote`, `AuditLog`, `Notification`, `OAuthHandoff`) must report `rowsecurity = true`. Check **Database → Advisors → Security Advisor** to confirm zero exposed public tables without RLS.

---

## 3. Configure Vercel Project Settings (Vercel Services — Beta)

MindSpark deploys as a multi-service Vercel project (`services` in `vercel.json`): `client` (Vite SPA) and `server` (Express API) are built independently and served under one domain via top-level `rewrites` (`/api/(.*)` → `server`, `/(.*)` → `client`).

> **Important — Root Directory Requirement:** In **Vercel Project Settings → General → Root Directory**, set the Root Directory to **`.` (repository root)**—not `client` or `server`. Vercel must read the root `vercel.json` to discover and orchestrate both services (`services.client` and `services.server`).
>
> _Rollback fallback note:_ `api/index.mjs` and the root `"vercel-build"` script remain in place temporarily as a rollback fallback until the Vercel Services Preview deployment passes all post-deploy smoke checks.

Import the GitHub repository into Vercel and verify these project settings (already encoded in `vercel.json`):

| Setting                         | Value                                                                                                                                     |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Root Directory**              | `.` (repository root containing `vercel.json`)                                                                                            |
| **Frontend Service (`client`)** | `root: "client"`, `framework: "vite"`, `buildCommand: "npm run build"`, `outputDirectory: "dist"`, SPA catch-all rewrite to `/index.html` |
| **Backend Service (`server`)**  | `root: "server"`, `framework: "express"`, `entrypoint: "src/app.ts"`, `buildCommand: "npm run db:generate && npm run build"`              |
| **Public Ingress Rewrites**     | `/api/(.*)` → `server`, `/(.*)` → `client`                                                                                                |
| **Local Multi-Service Testing** | Run `vercel dev` (or `vercel dev --local`) from the repository root                                                                       |
| **Node.js Version**             | `22.x` (or `24.x` / `26.x`)                                                                                                               |
| **Fluid Compute**               | Enabled (`"fluid": true` in `vercel.json`)                                                                                                |
| **Preferred Region**            | `sin1` (Singapore — closest to `ap-southeast-1` Supabase)                                                                                 |

---

## 4. Required Environment Variables in Vercel

Configure under **Project Settings → Environment Variables** (Production & Preview):

### Required

| Variable             | Description                                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`           | `production`                                                                                                        |
| `DATABASE_URL`       | Supabase **pooled** connection string (port `6543`, `?pgbouncer=true&connection_limit=1&sslmode=require`)           |
| `DIRECT_URL`         | Supabase **direct/session** connection string (port `5432`, `?sslmode=require`)                                     |
| `JWT_SECRET`         | Random secret ≥ 32 chars (generate with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`) |
| `JWT_REFRESH_SECRET` | Distinct random secret ≥ 32 chars (must differ from `JWT_SECRET`)                                                   |
| `CORS_ORIGIN`        | Allowed frontend origin(s), comma-separated (e.g. `https://mindspark.vercel.app`)                                   |
| `CLIENT_ORIGIN`      | Canonical frontend URL (e.g. `https://mindspark.vercel.app`)                                                        |
| `APP_TIMEZONE`       | `Asia/Kuala_Lumpur` (default for weekly report & dashboard date math)                                               |
| `VITE_API_BASE_URL`  | `/api` (same-origin rewrite handled by `vercel.json`)                                                               |

### Optional (Gracefully Disabled When Unset)

| Variable                                                                | Purpose                                                                                                                                                                     |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GOOGLE_CLIENT_ID`                                                      | Enables **Continue with Google** (see `docs/oauth-setup.md`)                                                                                                                |
| `APPLE_CLIENT_ID`                                                       | Enables **Sign in with Apple** Services ID (see `docs/oauth-setup.md`)                                                                                                      |
| `APPLE_TEAM_ID`                                                         | Apple Developer Team ID (10 chars)                                                                                                                                          |
| `APPLE_KEY_ID`                                                          | Apple Sign-In Key ID                                                                                                                                                        |
| `APPLE_PRIVATE_KEY`                                                     | Apple `.p8` private key with `\n` escaped newlines                                                                                                                          |
| `APPLE_REDIRECT_URI`                                                    | `https://<your-domain>/api/auth/apple/callback`                                                                                                                             |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`         | Enables password reset emails & weekly report email copies (protected by bounded timeouts and a lightweight SMTP circuit breaker)                                           |
| `TRUST_PROXY`                                                           | Proxy trust setting for non-Vercel reverse proxies (`1`, `true`, or proxy subnet; auto-enabled on Vercel when `VERCEL=1`, disabled by default on direct standalone servers) |
| `HEALTH_CHECK_TIMEOUT_MS`, `SMTP_TIMEOUT_MS`, `PDF_SUMMARY_CONCURRENCY` | Optional resilience tuning (defaults: `3000` ms health DB timeout, `10000` ms SMTP timeout, `3` concurrent learner queries during weekly summary PDF generation)            |
| `SEARCH_RATE_LIMIT_MAX`, `PDF_RATE_LIMIT_MAX`, `BCRYPT_ROUNDS`          | Optional rate-limit & hashing bounds (defaults: `60`/min search, `20`/min PDF export, `10` bcrypt rounds)                                                                   |

> **Fail-Fast Production Guard:** On startup in `NODE_ENV=production`, `server/src/infra/configuration/index.ts` refuses to boot if `DATABASE_URL` is not PostgreSQL or if `JWT_SECRET` / `JWT_REFRESH_SECRET` use dev defaults, are shorter than 32 characters, or match each other.

> **Rate Limiting & Telemetry Note:** Express includes bounded per-instance in-memory rate limiting (with `Retry-After` headers) on `/api/auth/login`, `/api/auth/forgot-password`, `/api/search`, and `/api/progress/*pdf`. Because Vercel Functions scale across ephemeral instances, enable **Vercel Firewall WAF rate limiting** on `/api/auth/*` and `/api/progress/*` for strict multi-region enforcement in high-traffic production. Internal telemetry (`GET /api/metrics`) and compliance logs (`GET /api/admin/audit-logs`) are restricted to `ADMIN` accounts only, and all `/api/*` responses carry `Cache-Control: no-store` and `X-Request-Id` correlation headers.

---

## 5. Post-Deploy Smoke Checks

After deployment completes, verify:

1. **Health check:** `GET https://<your-domain>/api/health` returns `200 OK` with `{ "status": "ok", "database": "connected" }`.
2. **Auth & Scoping:** Sign in with your bootstrapped production administrator account (create & approve an educator account, assign learners, and confirm each educator sees only their assigned learners).
3. **Search & Notifications:** Search `"Aiman"` and `"Literacy"` in the topbar search; verify results open cleanly; assign an activity and confirm a notification appears in the bell dropdown and marks as read.
4. **Learning Session + Rewards:** Complete a short activity and verify stars/stickers persist across a full page reload.
5. **Reports, Print & Weekly PDF:** Open `Reports → Aiman`, test **Print Report** preview, select an ISO week, and download both the single-learner PDF (`mindspark-weekly-report-aiman-<YYYY-Www>.pdf`) and consolidated weekly summary PDF.
6. **OAuth State:** On Login/Registration screens, verify Google/Apple buttons show clear disabled notices when env vars are unset, or launch the configured OAuth flow once keys are added per `docs/oauth-setup.md`.
