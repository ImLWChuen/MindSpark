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

## 2. Run Migrations, RLS Verification & Idempotent Seed

Run these commands once from your local machine (or CI deploy step) with `DATABASE_URL` and `DIRECT_URL` pointed at Supabase:

```bash
# 1. Validate schema & generate Prisma client
npm run db:generate

# 2. Apply PostgreSQL migrations (includes 20261225000001_enable_rls!)
npm run db:migrate:deploy

# 3. Seed demo & team accounts + predefined activities (strictly idempotent via upsert)
npm run db:seed
```

### Optional: Migrate Existing Local SQLite Data (`server/prisma/dev.db`)

If you want to carry over local development records from `server/prisma/dev.db`:

```bash
# Preview source counts without modifying Supabase:
npm run db:migrate:sqlite -- --dry-run

# Execute idempotent copy into Supabase:
npm run db:migrate:sqlite -- --sqlite prisma/dev.db
```

### Verify Supabase Row Level Security (RLS)

Migration `20261225000001_enable_rls` (and standalone `server/prisma/supabase-rls.sql`) enables RLS on every `public` table and revokes `anon`/`authenticated` Data API table privileges. Verify in **Supabase Dashboard → SQL Editor**:

```sql
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;
```

Every application table (`User`, `AuthIdentity`, `PasswordResetToken`, `Student`, `Preference`, `EducatorStudentAccess`, `Activity`, `Assignment`, `Session`, `Attempt`, `Response`, `RewardTransaction`, `EducatorNote`, `AuditLog`, `Notification`) must report `rowsecurity = true`. Check **Database → Advisors → Security Advisor** to confirm zero exposed public tables without RLS.

---

## 3. Configure Vercel Project Settings

Import the GitHub repository into Vercel and verify these project settings (already encoded in `vercel.json`):

| Setting | Value |
| --- | --- |
| **Framework Preset** | `Other` (handled by `vercel.json`) |
| **Root Directory** | `.` (repository root) |
| **Install Command** | `npm install` (runs `postinstall` → `prisma generate`) |
| **Build Command** | `npm run vercel-build` (`db:generate` + client Vite build + server `tsc && tsc-alias`) |
| **Output Directory** | `client/dist` |
| **Node.js Version** | `22.x` (or `24.x` / `26.x`) |
| **Fluid Compute** | Enabled (`"fluid": true` in `vercel.json`) |
| **Preferred Region** | `sin1` (Singapore — closest to `ap-southeast-1` Supabase) |

---

## 4. Required Environment Variables in Vercel

Configure under **Project Settings → Environment Variables** (Production & Preview):

### Required
| Variable | Description |
| --- | --- |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Supabase **pooled** connection string (port `6543`, `?pgbouncer=true&connection_limit=1&sslmode=require`) |
| `DIRECT_URL` | Supabase **direct/session** connection string (port `5432`, `?sslmode=require`) |
| `JWT_SECRET` | Random secret ≥ 32 chars (generate with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`) |
| `JWT_REFRESH_SECRET` | Distinct random secret ≥ 32 chars (must differ from `JWT_SECRET`) |
| `CORS_ORIGIN` | Allowed frontend origin(s), comma-separated (e.g. `https://mindspark.vercel.app`) |
| `CLIENT_ORIGIN` | Canonical frontend URL (e.g. `https://mindspark.vercel.app`) |
| `APP_TIMEZONE` | `Asia/Kuala_Lumpur` (default for weekly report & dashboard date math) |
| `VITE_API_BASE_URL` | `/api` (same-origin rewrite handled by `vercel.json`) |

### Optional (Gracefully Disabled When Unset)
| Variable | Purpose |
| --- | --- |
| `GOOGLE_CLIENT_ID` | Enables **Continue with Google** (see `docs/oauth-setup.md`) |
| `APPLE_CLIENT_ID` | Enables **Sign in with Apple** Services ID (see `docs/oauth-setup.md`) |
| `APPLE_TEAM_ID` | Apple Developer Team ID (10 chars) |
| `APPLE_KEY_ID` | Apple Sign-In Key ID |
| `APPLE_PRIVATE_KEY` | Apple `.p8` private key with `\n` escaped newlines |
| `APPLE_REDIRECT_URI` | `https://<your-domain>/api/auth/apple/callback` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Enables password reset emails & weekly report email copies |

> **Fail-Fast Production Guard:** On startup in `NODE_ENV=production`, `server/src/infra/configuration/index.ts` refuses to boot if `DATABASE_URL` is not PostgreSQL or if `JWT_SECRET` / `JWT_REFRESH_SECRET` use dev defaults, are shorter than 32 characters, or match each other.

> **Rate Limiting Note:** Express includes per-instance in-memory rate limiting on `/api/auth/login` and `/api/auth/forgot-password` (capped to prevent memory leaks). For strict multi-region distributed rate limiting in high-traffic production, enable **Vercel Firewall WAF rate limiting** on `/api/auth/*`.

---

## 5. Post-Deploy Smoke Checks

After deployment completes, verify:

1. **Health check:** `GET https://<your-domain>/api/health` returns `200 OK` with `{ "status": "ok", "database": "connected" }`.
2. **Auth & Scoping:** Sign in as `amina@ppdk.usm.my` and confirm only Amina's assigned learners appear (`Aiman`, `Mei Ling`, `Danial`).
3. **Search & Notifications:** Search `"Aiman"` and `"Literacy"` in the topbar search; verify results open cleanly; assign an activity and confirm a notification appears in the bell dropdown and marks as read.
4. **Learning Session + Rewards:** Complete a short activity and verify stars/stickers persist across a full page reload.
5. **Reports, Print & Weekly PDF:** Open `Reports → Aiman`, test **Print Report** preview, select an ISO week, and download both the single-learner PDF (`mindspark-weekly-report-aiman-<YYYY-Www>.pdf`) and consolidated weekly summary PDF.
6. **OAuth State:** On Login/Registration screens, verify Google/Apple buttons show clear disabled notices when env vars are unset, or launch the configured OAuth flow once keys are added per `docs/oauth-setup.md`.
