# MindSpark — PPDK USM Inclusive Digital Learning Platform

A mobile-first, tablet-optimised, and offline-resilient web/PWA learning platform designed for special-needs (including autistic) learners aged 3 to 17 at **PPDK Universiti Sains Malaysia (USM)**, built following the **4+1 View Model** layered architecture for CKS221 / CSE341 Software Architecture & Design.

## Tech Stack

- **Client (`/client`)**: React 18, TypeScript, Vite 6, installable PWA (`vite-plugin-pwa` / Workbox), IndexedDB offline persistence via Dexie 4, Pointer Events + `perfect-freehand` whiteboard, `@fontsource` self-hosted accessible typography (`Montserrat`, `Atkinson Hyperlegible`, `OpenDyslexic`)
- **Server (`/server`)**: Node.js + Express + TypeScript (deployed on Vercel Serverless Functions), REST + JSON, JWT + refresh token rotation + Google OAuth + Learner QR/PIN entry, bcrypt, Zod validation, `pdf-lib` unified A4 report generation, Prisma ORM on **Supabase PostgreSQL** (with PostgreSQL Row-Level Security)
- **Quality & CI**: Vitest, React Testing Library, Supertest, ESLint 9 (strict architectural import-boundary enforcement), Prettier, GitHub Actions CI (`CI - Lint & Test`)

## Architecture-to-Code Mapping

| Architectural Layer | Client Path (`client/src/...`) | Server Path (`server/src/...`) | Responsibility |
| --- | --- | --- | --- |
| **Presentation (`ui.*`)** | `ui/profile_management` | — | Educator/admin auth, Google OAuth, student profiles, avatar builder & sensory preferences |
| | `ui/educator_dashboard` | — | Educator/admin workspace, live classroom monitor, curriculum analytics & session launcher |
| | `ui/activity_management` | — | Stage-aware activity catalogue (Early Years / Primary / Secondary), filters & assignment queue |
| | `ui/learner_home` | — | Learner Home experience, QR/PIN login, customizable scene backgrounds, sticker buddy & controls |
| | `ui/learning_player` | — | Distraction-free touch learning player (<100 ms local feedback), Audio Required gate, Calm Corner & tutorials |
| | `ui/whiteboard` | — | Object-based Classroom Whiteboard optimised for Apple Pencil, touch, and smartboards |
| | `ui/communication_support` | — | Visual/audio AAC communication support cards & schedules |
| | `ui/rewards_feedback` | — | Ethical non-resetting stars, Sticker Book, Golden sticker unlocks & buddy selection |
| | `ui/progress_reports` | — | Unified Apple Health-inspired Student Progress Reports, deterministic metrics & A4 PDF download |
| | `ui/motion` | — | Authoritative `CalmModeProvider`, reduced-motion view transitions, focus traps & toasts |
| **Business Logic (`service.*`)** | `service/profile_service` | `service/profile_service` | User/student profiles, sensory preferences, tier audits, educator-student access |
| | `service/learner_auth` | `service/learner_auth` | Scoped learner QR/PIN authentication & practice-only tokens |
| | `service/activity_catalog` | `service/activity_catalog` | Built-in & educator-authored activities across Early Years, Primary & Secondary stages |
| | `service/assignment_service` | `service/assignment_service` | Student activity queue, ordering & difficulty assignment |
| | `service/learning_engine` | `service/learning_engine` | Question delivery, non-punitive retry loop, checkpoints & <100 ms local evaluation |
| | `service/classroom_service` | `service/classroom_service` | Live pause ("Eyes on Teacher"), teacher hints, visual schedules & custom AAC assets |
| | `service/communication_service` | `service/communication_service` | Visual/audio communication prompt logic |
| | `service/feedback_service` | `service/feedback_service` | Provisional offline & authoritative server reward evaluation |
| | `service/progress_service` | `service/progress_service` | Deterministic progress aggregation, teacher observations & unified A4 PDF generation |
| | `service/analytics_service` | `service/analytics_service` | Mastery heatmap, pacing & behavioural/sensory telemetry aggregation |
| | `service/sync_manager` | — | Offline outbox flush, Safari lifecycle hooks (`visibilitychange`/`pagehide`/`online`), backoff + jitter & DLQ |
| **Data (`data.*`)** | `data/repositories` | `data/repositories` | Persistence repository abstractions (Prisma & client adapters) |
| | `data/database_adapter` | `data/database_adapter` | Dexie/IndexedDB (client) & Prisma/PostgreSQL (server) database adapters |
| | `data/local_cache` | — | Account-scoped offline activity, media & profile cache |
| | `data/sync_queue` | — | Durable Dexie outbox with transparent memory fallback on Safari IndexedDB errors |
| **Infrastructure (`infra.*`)** | `infra/authentication` | `infra/authentication` | JWT sessions, refresh token rotation, signed asset URLs, SMTP/Resend transactional email |
| | `infra/authorization` | `infra/authorization` | Role-based access control (`ADMIN`, `EDUCATOR`, scoped `LEARNER`) & record ownership guards |
| | `infra/security` | `infra/security` | AES-256-GCM field encryption with key rotation & security helpers |
| | `infra/logging_audit` | `infra/logging_audit` | PII-free structured logging & audit trail |
| | `infra/error_handling` | `infra/error_handling` | React error boundaries, lazy chunk recovery & Express error middleware |
| | `infra/monitoring` | `infra/monitoring` | Health probes & latency diagnostics |
| | `infra/configuration` | `infra/configuration` | Environment & runtime configuration |
| **Shared (`shared/`)** | `shared/models`, `shared/types`, `shared/utils`, `shared/i18n` | `shared/models`, `shared/types`, `shared/utils` | Domain entities, DTOs, reporting metrics, pointer/stylus capability helpers, SW session reload guard, EN/BM i18n |
| **HTTP Transport (`api/`)** | — | `api/` | Express REST routers & Zod request validation |

## Strict Architectural Dependency Rule

Enforced automatically via `eslint.config.js` (`no-restricted-imports`) and `server/tests/architecture.test.ts`:

```text
ui.* -> service.* -> data.*
```

- `infra.*` is cross-cutting (cannot import `ui.*`, `service.*`, or `data.*`).
- `shared/` contains pure models, types, i18n, and utilities usable by all layers.

## Five Software Quality Attributes

| Quality Attribute | Key Implementation Mechanisms | Verification & Evidence |
| --- | --- | --- |
| **1. Usability & Accessibility (Special-Needs & Mobile-First)** | 6 saved visual themes (Soft Cream, Dark Slate, High Contrast, Protanopia/Deuteranopia/Tritanopia-safe), `OpenDyslexic` & `Atkinson Hyperlegible`, 1.0x to 2.0x font scaling, authoritative `CalmModeProvider`, Audio Cues Required readiness gate, tap-only alternatives, non-punitive retries, Calm Corner (Breathing, Bubbles, Gentle Clicker), iOS/iPadOS Safari `100dvh` + `viewport-fit=cover` + safe-area insets + `>=16px` coarse-pointer input zoom prevention + `>=44px` touch targets | `client/tests/calmMode.test.tsx`, `client/tests/learnerGameThemes.test.tsx`, `client/tests/mobileSafariAndStylus.test.tsx` |
| **2. Modularity & Extensibility** | Strict layered architecture (`ui.* -> service.* -> data.*`), zero-dependency shared utilities (`pointerCapabilities.ts`, `swUpdateGuard.ts`, `reportingMetrics.ts`), DB-backed reward & activity catalogues (`catalogDefaults.ts`, `stickerCatalog.ts`), bilingual EN/BM dictionary | `eslint.config.js`, `server/tests/architecture.test.ts` |
| **3. Fault Tolerance & Offline Resilience** | Dexie/IndexedDB transactional outbox (100-event batches or 5 s flush) with automatic memory fallback on Safari `InvalidStateError`/`QuotaExceededError`, `visibilitychange`/`pagehide`/`online`/`offline` lifecycle sync hooks, capped exponential backoff + jitter, non-destructive dead-letter quarantine, Service Worker mid-session reload guard (`swUpdateGuard.ts`), Workbox offline runtime caching for voice clips, buddies, backgrounds & activities | `client/tests/productionUpgradeClient.test.tsx`, `client/tests/mobileSafariAndStylus.test.tsx`, `server/tests/resilienceHardening.test.ts` |
| **4. Performance & Stylus Responsiveness** | Sub-100 ms local answer evaluation (`LOCAL_FEEDBACK_LATENCY_BUDGET_MS`), code-split route views via `lazyWithRecovery`, vendor chunking (`react-vendor`, `icons-vendor`), ref-driven whiteboard cursor overlays (zero React re-renders during `pointermove`), `getCoalescedEvents()` Apple Pencil/stylus sampling, `requestAnimationFrame` canvas batching, `lostpointercapture` cleanup | `client/tests/learningPlayer.test.tsx`, `client/tests/mobileSafariAndStylus.test.tsx`, `server/tests/progress.test.ts` |
| **5. Security & Privacy** | Helmet CSP & security headers, bcrypt password hashing, JWT + refresh token rotation + account revocation, strict RBAC (`ADMIN` / `EDUCATOR` / scoped `LEARNER`), Supabase PostgreSQL RLS across all tables, AES-256-GCM field encryption, short-lived signed asset URLs, per-account offline cache/outbox isolation on account switch, PII-free telemetry & structured logs | `server/tests/auth.flows.test.ts`, `server/tests/infra.auth.test.ts`, `server/tests/productionUpgrade.test.ts` |

## Mobile Safari, iPadOS & Apple Pencil Notes

- **Viewport & Safe Areas**: Uses `viewport-fit=cover`, progressive `100dvh` with `100vh` fallback, and `env(safe-area-inset-*)` padding across auth, educator, learner home, activity player, and fullscreen whiteboard views without blocking pinch-zoom.
- **Touchscreen Ergonomics**: Primary interactive controls target at least `44 x 44 px` (with `64 px` learner answer targets), `touch-action: manipulation`, non-hover-dependent active states, and `font-size: max(1rem, 16px)` on coarse-pointer inputs to prevent iOS Safari focus zoom.
- **Apple Pencil & Stylus**: Uses standard Web Pointer Events (`pointerType`, `pressure`, `tiltX`, `tiltY`, `getCoalescedEvents()`, `setPointerCapture`, `lostpointercapture`) with optional Stylus-Only drawing mode (fingers pan/zoom/select while stylus inks). Native iPadOS PencilKit features (such as Double-Tap tool switching or Squeeze) are not exposed to Safari web apps and are not simulated.

## Quick Start

1. Configure `server/.env` with `DATABASE_URL` and `DIRECT_URL` (used by Prisma CLI commands), and export `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, and optional SMTP settings in your shell before starting `npm run dev` (the Express dev server reads `process.env` directly). Never commit `server/.env`.
2. Install dependencies, generate the Prisma client, deploy PostgreSQL migrations (including all Supabase Row-Level Security migrations), seed demo records, and start both dev servers:

```bash
npm install
npm run db:generate
npm run db:migrate:deploy
npm run db:seed
npm run dev
```

> **Note for existing local databases:** `npm run db:migrate:deploy` applies all SQL migrations including RLS hardening. If an existing local database was previously created with `npm run db:push` (without migration history), recreate or baseline it before running `npm run db:migrate:deploy`.

- **Client PWA**: `http://localhost:5173`
- **Server API**: `http://localhost:4000`

### Verification Commands

```bash
npm run lint
npm run format:check
npm run build
npm test --workspace=client
npm test --workspace=server
```

### Demo Accounts

Running `npm run db:seed` creates fixed local/demo accounts defined in `server/src/data/database_adapter/seedDemoUsers.ts`:

- **Learners:** `Aiman` / PIN `1234` (accessible via `#/learner-login` or Educator Dashboard launch)
- **Educators:** `amina@ppdk.usm.my` / `educator123`
- **Admin:**
  - Local demo seed (`npm run db:seed` via `seedDemoUsers.ts`): `admin` or `admin@ppdk.usm.my` / `admin123`
  - Production bootstrap (`npm run db:bootstrap:prod` via `ADMIN_ACCOUNT` / `BOOTSTRAP_ADMIN_PASSWORD`): `admin@mindspark.my` / `adminMS12345`

## Additional Documentation

- [Requirements Traceability Matrix](docs/requirements-traceability.md)
- [Architecture Decision Records (`docs/adr/`)](docs/adr/)
