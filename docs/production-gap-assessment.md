# MindSpark — Production Gap Assessment

**Branch:** `main`  
**Baseline Commit SHA:** `25840cab17a536f7e8aba4abb785da958a36b00a`  
**Audit Date:** 2026-12-26  
**Scope:** Full-stack verification of the checked-out repository against the MindSpark Production-Ready Engineering Upgrade requirements.

---

## 1. Verified Technology Stack & Architecture

| Layer / Area | Verified Implementation | Source Reference |
| --- | --- | --- |
| Frontend runtime | React `18.3.1`, TypeScript `5.7.2`, Vite `6.0.3`, `vite-plugin-pwa` `0.21.1` (Workbox), `dexie` `4.0.10`, `lucide-react` `1.96.0`, `@fontsource/montserrat` `5.3.0`, `zod` `3.25.76` | `client/package.json`, `client/vite.config.ts` |
| Backend runtime | Node.js (CI: 22, local: 25.2.1), Express `4.21.2`, TypeScript `5.7.2`, Prisma `5.22.0`, `zod` `3.24.1`, `jsonwebtoken` `9.0.2`, `bcrypt` `5.1.1`, `helmet` `8.0.0`, `cors` `2.8.5`, `pdf-lib` `1.17.1` + `fontkit` `3.1.1` | `server/package.json`, `server/src/app.ts` |
| Database & deployment | PostgreSQL (Supabase pooled `DATABASE_URL` + direct `DIRECT_URL`), RLS migration `20261225000001_enable_rls`, Vercel Services (`client` + `server`, Fluid Compute, `maxDuration: 30`), `APP_TIMEZONE="Asia/Kuala_Lumpur"` | `server/prisma/schema.prisma`, `vercel.json`, `server/prisma/supabase-rls.sql` |
| Architecture boundaries | `ui.* → service.* → data.*`; cross-cutting `infra.*`; layer-free `shared/`. Enforced by ESLint `no-restricted-imports` and `server/tests/architecture.test.ts`. | `eslint.config.js`, `server/tests/architecture.test.ts` |

---

## 2. Baseline Verification Results (Pre-Change)

| Check | Status | Notes |
| --- | --- | --- |
| `npm run lint` | **PASS** (exit 0) | ESLint + architectural import rules pass cleanly. |
| `npm exec --workspace=server -- prisma validate` | **PASS** (exit 0) | Schema is valid. |
| `npm run build` | **PASS** (exit 0) | Client Vite + PWA (`dist/sw.js`) and server `tsc && tsc-alias` succeed. |
| Client tests (`client` workspace) | **PASS** (13 files, 70/70 tests) | All existing UI/service unit tests pass. |
| `npm run format:check` | **FAIL** (119 files) | Windows `core.autocrlf=true` checked out CRLF line endings while `.prettierrc` defaults to LF. |
| Server tests (`server` workspace) | **PARTIAL FAIL** (5 passed / 9 failed) | `server/.env` points to remote Supabase with `connection_limit=1`; parallel Vitest workers exceed 5000ms default timeout over WAN RTT. Docker daemon is not running locally to host a local Postgres 16 container during baseline. |

---

## 3. Code-Referenced Gap Matrix

| Requirement Area | Current Reality (Verified in Code) | Status | Gap & Remediation Plan |
| --- | --- | --- | --- |
| **3.1 Developmental Tiers (Kindergarten / Primary / Teen)** | `Student.ageGroup` is a nullable free-text string (`server/prisma/schema.prisma:95`). No tier enum, tier override history, learner PIN/QR login, or tier-specific touch/reading/chunk rules exist. | **Missing** | Add `developmentalTier` (`KINDERGARTEN` \| `PRIMARY` \| `TEEN`), `tierOverriddenBy`, `tierAuditHistory` (`StudentTierAudit`), learner quick-entry PIN/QR support, and tier-aware `LearningPlayer` / `ActivityQuestionView` modes (64/48/44 px targets, 2–3 / 3–4 / multi-step cards). |
| **3.2 Sensory Profile Engine** | `Preference` (`server/prisma/schema.prisma:115-126`) has only 6 fields (`audioEnabled`, `animationEnabled`, `difficulty`, `rewardsEnabled`, `celebrationSoundEnabled`, `visualHighContrast`). No versioned `sensoryConfig`, no 6 visual themes, no font family/scale, no motor debounce, no educator lock. | **Incomplete** | Extend `Preference` additively with `sensoryConfigJson` (schema-versioned v1), `sensoryLocked`, `sensoryLockedBy`, `sensoryLockedAt`, and `SensoryProfileAudit`. Validate with Zod on client & server, apply live CSS variables/themes/fonts/debounce, and enforce lock/override RBAC. |
| **3.3 Non-Punitive Learning Feedback** | `client/src/service/learning_engine/evaluator.ts` advances on max retries with supportive copy, and `ActivityQuestionView.tsx` has no negative buzzer/shake. However, it does **not** disable tried wrong options at `0.4` opacity with neutral symbol, does **not** trigger scaffolded hint specifically after 2 wrong attempts, does **not** re-queue unanswered cards to end of deck, and does **not** separate independent vs hint-assisted vs guided responses. | **Incomplete** | Upgrade `evaluator.ts`, `sessionState.ts`, `ActivityQuestionView.tsx`, and `LearningPlayer.tsx` with per-card disabled wrong options (`opacity: 0.4` + neutral icon/label), 2-wrong scaffolded hint, end-of-deck card re-queueing with safe loop guard, and explicit assistance classification. |
| **3.4 Calm Corner** | Not implemented anywhere in client or server. | **Missing** | Implement persistent Calm Corner button in `LearningPlayer`, pause timer + session checkpoint, guided breathing, silent tactile bubble grid, 1–3 min countdown, sensory-aware motion/audio, resume action, and `calm_corner_enter` / `calm_corner_exit` telemetry events. |
| **3.5 Ethical Gamification** | `RewardTransaction` + `FeedbackService` (`server/src/service/feedback_service/index.ts`) already enforce append-only atomic DB idempotency (`star-claim:${attempt.id}`). Missing cumulative non-resetting practice days, DB-backed `RewardCatalogItem`, and single active learner reward target progress. | **Partial** | Add `RewardCatalogItem` & `StudentRewardGoal` models, cumulative practice-day computation (no streak reset penalties), and active target progress UI. |
| **3.6 Educator Operations (AAC Media, Visual Schedules, Curriculum/IEP)** | `Activity` stores `questionsJson` as a blob (`schema.prisma:146`); `Assignment` has `queueOrder` (`schema.prisma:163`). Missing curriculum framework/domain/skill/standard/IEP-RPI tables, private AAC/media asset management with signed URLs, and group/individual 1–4 module visual schedule workflows. | **Missing / Partial** | Add normalized `CurriculumFramework`, `CurriculumStandard`, `IepGoal`, `ActivityCurriculumMap`, `LessonAsset`, `VisualSchedule`, and `VisualScheduleItem` tables, private storage adapter with HMAC/Supabase signed URLs, MIME/size validation, and educator CRUD UIs. |
| **3.7 Realtime Classroom Live Controls** | Not implemented. No classroom command persistence, broadcast transport, acknowledgement, or "Eyes on Teacher" global pause overlay. | **Missing** | Persist `ClassroomCommand` & `ClassroomCommandAck` before dispatch; implement Vercel-compatible realtime transport (Supabase Realtime Broadcast/Presence adapter with SSE/bounded polling fallback), authorized classroom/student scoping, and calm high-contrast pause overlay. |
| **3.8 Educator Dashboard (3 Integrated Views)** | `EducatorDashboard.tsx` shows weekly snapshot, calendar, and assignment list. Missing View A (Live Classroom Monitor), View B (Curriculum & Mastery Heatmap + Pacing + Top 3 Bottlenecks), and View C (Behavioral & Sensory Telemetry). | **Partial** | Add tabbed/integrated Live Classroom Monitor, Curriculum & Progress Analytics (Not Started / Emerging / Developing / Mastered across ≥2 sessions; >40% bottleneck rule), and Behavioral & Sensory Telemetry views powered by server-side analytics endpoints. |
| **4. Immutable Learning Event Telemetry** | Only `Attempt` and `Response` exist (`schema.prisma:187-231`). No event stream, no `activeSensorySnapshot`, no rapid-tap detection, no calm-corner or teacher-pause events. | **Missing** | Add immutable `LearningEvent` table with unique `eventId` / idempotency constraint, `activeSensorySnapshotJson`, UTC timestamps, sequence numbers, and composite indexes `(studentId, occurredAt)`, `(sessionId, occurredAt)`, `(eventType, occurredAt)`. |
| **5. Offline-First Dexie Persistence & Sync** | `client/src/data/database_adapter/index.ts`, `local_cache/index.ts`, and `service/sync_manager/index.ts` are 6-line placeholders. `offlineQueue.ts`, `pausedSessions.ts`, and `noteQueue.ts` rely on `localStorage`. | **Placeholder** | Implement real versioned Dexie v4 IndexedDB database (`MindSparkOfflineDb`), local cache (profiles, preferences, assignments, activities, media metadata, checkpoints), durable transactional event/attempt/note outbox, dead-letter quarantine, 100-event / 5s batch sync manager with capped exponential backoff + jitter, and account-switch cache isolation. |
| **6. Security & Privacy Hardening** | Strong foundation: bcrypt, short-lived JWT, OAuth nonce/state/handoff cookies, RLS migration, fail-fast production config, `X-Request-Id`, `no-store`, RBAC + assigned-student guards. Gaps: Helmet CSP disabled (`app.ts:68`), refresh tokens lack DB revocation/rotation table, no telemetry/upload rate limits, no envelope encryption utility for sensitive notes, and new tables require RLS. | **Partial** | Enable strict CSP headers, add `RefreshTokenRecord` rotation/revocation + optional HttpOnly cookie support, add telemetry/upload rate limiters, add optional AES-256-GCM field-level encryption adapter for sensitive notes (key-managed via env), update `supabase-rls.sql` + migration for all new tables, and expand authorization/security tests. |
| **9. PDF Reporting (Report A & Report B)** | `weeklyPdfGenerator.ts` uses `pdf-lib` with Unicode fonts (DejaVu + Unifont) and produces dynamic-page weekly reports. Does **not** guarantee exact 2-page A4 Report A layout with mastery/independence/Calm Corner/rapid-tap/home-practice/3 signatures, nor Report B cohort distributions & A/B/C intervention groups. | **Partial** | Extend `weeklyPdfGenerator.ts` and `progress_service` to generate deterministic **exactly 2-page A4** Individual Learner Progress Reports (Report A) and Class/Cohort Teaching Reports (Report B) with configurable A/B/C intervention thresholds, escaping, and audit logging. |
| **11. Hardcoded Data Reduction** | `PREDEFINED_ACTIVITIES` is seeded idempotently; `STICKER_CATALOG` is static in `shared/models/stickerCatalog.ts`; no DB-backed reward catalog, curriculum standards, school metadata, or home-practice catalog. | **Partial** | Move reward catalog, home-practice catalog, curriculum standards, IEP goals, school settings, and mastery/intervention thresholds into validated DB tables with deterministic idempotent seeds. |

---

## 4. Technical Debt & Risk Register

1. **Line-ending mismatch on Windows**: Adding `.gitattributes` (`* text=auto eol=lf`) and formatting touched/repository files prevents `prettier --check` CI vs Windows drift.
2. **Server test isolation**: Existing server integration tests assume a fast local PostgreSQL instance (as in GitHub Actions `postgres:16-alpine`). When `DATABASE_URL` points to remote Supabase with `connection_limit=1`, parallel Vitest suites contend on the single connection and time out. New unit, repository-contract, analytics, PDF, offline, and fault-injection tests should run deterministically without requiring remote cloud access, while migration/DB integration tests target a disposable PostgreSQL instance.
3. **In-memory rate limiting & monitoring on Vercel**: Ephemeral serverless instances do not share in-memory Maps; per-instance limiters remain defense-in-depth while Vercel Firewall WAF / Upstash Redis hooks and platform telemetry are documented and wired cleanly.
