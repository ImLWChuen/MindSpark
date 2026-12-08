# PPDK Digital Learning Platform (Assignment 2 Prototype)

A web/tablet learning application for special-needs (initially autistic) learners at **PPDK USM**, built following the 4+1 View Model architecture from Assignment 1 (Group 26).

## Tech Stack

- **Client (`/client`)**: React + TypeScript + Vite, installable PWA (`vite-plugin-pwa` / Workbox), IndexedDB via Dexie
- **Server (`/server`)**: Node.js + Express + TypeScript, REST + JSON, JWT auth, bcrypt, Zod validation, Prisma ORM (SQLite local dev / PostgreSQL production)
- **Testing & Quality**: Vitest, Supertest, Playwright, ESLint (with architectural import-boundary enforcement), Prettier, GitHub Actions CI

## Architecture-to-Code Mapping

| Assignment 1 Package / Layer     | Client Path (`client/src/...`)  | Server Path (`server/src/...`)  | Responsibility                                                    |
| -------------------------------- | ------------------------------- | ------------------------------- | ----------------------------------------------------------------- |
| **Presentation (`ui.*`)**        | `ui/profile_management`         | —                               | Student/educator profile & sensory preference UI                  |
|                                  | `ui/educator_dashboard`         | —                               | Educator/admin workspace & student session launcher               |
|                                  | `ui/activity_management`        | —                               | Activity catalogue browser & assignment queue UI                  |
|                                  | `ui/learning_player`            | —                               | Distraction-free touch learning player (<100 ms local feedback)   |
|                                  | `ui/communication_support`      | —                               | Visual/audio communication support cards                          |
|                                  | `ui/rewards_feedback`           | —                               | Configurable stars, points, badges & celebration UI               |
|                                  | `ui/progress_reports`           | —                               | Progress summaries, session comparison & observation notes        |
| **Business Logic (`service.*`)** | `service/profile_service`       | `service/profile_service`       | User/student profiles, preferences, educator-student access       |
|                                  | `service/activity_catalog`      | `service/activity_catalog`      | Predefined literacy, numeracy & visual-matching catalogue         |
|                                  | `service/assignment_service`    | `service/assignment_service`    | Student activity queue & difficulty assignment                    |
|                                  | `service/learning_engine`       | `service/learning_engine`       | Question delivery, retry loop & sub-100 ms local evaluation       |
|                                  | `service/communication_service` | `service/communication_service` | Visual/audio communication prompt logic                           |
|                                  | `service/feedback_service`      | `service/feedback_service`      | Provisional offline & authoritative server reward evaluation      |
|                                  | `service/progress_service`      | `service/progress_service`      | Attempt aggregation, session comparison & observation notes       |
|                                  | `service/sync_manager`          | `service/sync_manager`          | Offline queue flush, auto-sync on reconnect & manual retry        |
| **Data (`data.*`)**              | `data/repositories`             | `data/repositories`             | Persistence repository abstractions                               |
|                                  | `data/database_adapter`         | `data/database_adapter`         | Dexie (client) / Prisma (server) database adapters                |
|                                  | `data/local_cache`              | `data/local_cache`              | Offline activity/media/profile caching                            |
|                                  | `data/sync_queue`               | `data/sync_queue`               | Pending offline attempt & note queue                              |
| **Infrastructure (`infra.*`)**   | `infra/authentication`          | `infra/authentication`          | JWT session handling & password hashing                           |
|                                  | `infra/authorization`           | `infra/authorization`           | RBAC (`ADMIN` / `EDUCATOR`) & assigned-student guards             |
|                                  | `infra/logging_audit`           | `infra/logging_audit`           | Structured logging & audit trail                                  |
|                                  | `infra/error_handling`          | `infra/error_handling`          | Unified error types & Express error middleware                    |
|                                  | `infra/monitoring`              | `infra/monitoring`              | Health checks & latency metrics                                   |
|                                  | `infra/configuration`           | `infra/configuration`           | Environment & runtime configuration                               |
| **Shared (`shared/`)**           | `shared/models`, `shared/types` | `shared/models`, `shared/types` | Domain entities (`user`, `student`, `activity`, etc.) & DTO types |
| **HTTP Transport (`api/`)**      | —                               | `api/`                          | Express REST routers & Zod request validation                     |

## Strict Dependency Rule

Enforced via `eslint.config.js` (`no-restricted-imports`) and automated architecture tests:
`ui.* -> service.* -> data.*` (`infra.*` is cross-cutting; `shared/` is usable by all layers).

## Quick Start

```bash
npm install
npm run db:generate
npm run db:push
npm run db:seed
npm run dev
```

- Client PWA: `http://localhost:5173`
- Server API: `http://localhost:4000`

### Demo Accounts

Running `npm run db:seed` (and starting the dev server with `npm run dev`) automatically ensures these accounts exist:

- **Educators:**
  - `amina@ppdk.usm.my` / `educator123`
  - `lohwchuen@student.usm.my` / `123456`
  - `limpeixuan8@student.usm.my` / `123456`
  - `koaykeying@student.usm.my` / `123456`
  - `hanzheng05z@student.usm.my` / `123456`
  - `chengxinyi@student.usm.my` / `123456`
- **Admin:** `admin` (or `admin@ppdk.usm.my`) / `admin123`
