# ADR-0002: Additive Data Model Extension & Immutable Learning Telemetry

**Status:** Accepted  
**Date:** 2026-12-26

## Context

The existing Prisma PostgreSQL schema (`server/prisma/schema.prisma`) supports core users, students, basic boolean preferences, activities (`questionsJson`), assignments, sessions, attempts, responses, append-only rewards, educator notes, notifications, and audit logs. Production requirements demand:
- Developmental tiers with audit history (without collecting full DOB).
- Schema-versioned sensory configuration with educator lock and override audit trail.
- Normalized curriculum frameworks, standards, IEP/RPI goals, private AAC/media assets, and 1–4 module visual schedules.
- Immutable event-level learning telemetry capturing `activeSensorySnapshot` at event time for mastery, bottleneck, and behavioral/sensory analytics.
- DB-backed catalogs (reward targets, home-practice ideas, school metadata) to eliminate hardcoded business data.

Existing production/staging records must not be destroyed or overwritten during migration.

## Decision

1. **Strictly Additive Prisma Migrations:** Add nullable or safely defaulted columns to `Student`, `Preference`, `Response`, and `Activity`, and introduce normalized tables (`StudentTierAudit`, `SensoryProfileAudit`, `LearningEvent`, `CurriculumFramework`, `CurriculumStandard`, `IepGoal`, `ActivityCurriculumMap`, `LessonAsset`, `VisualSchedule`, `VisualScheduleItem`, `ClassroomCommand`, `ClassroomCommandAck`, `RewardCatalogItem`, `StudentRewardGoal`, `HomePracticeActivity`, `SchoolSetting`, `RefreshToken`).
2. **Legacy Compatibility Preserved:** Retain `Activity.questionsJson` and existing `Preference` boolean columns synchronized with `sensoryConfigJson` so all existing API consumers and historical attempts continue functioning without breakage.
3. **Immutable Event Ledger (`LearningEvent`):**
   - Enforces `@unique` on `eventId` (UUID generated on client) for idempotent batch replay.
   - Stores `occurredAt` (UTC `Timestamptz(3)`), `receivedAt` (server UTC), `clientSeq`, `deviceId`, `schemaVersion`, `eventType`, `lessonId`, `cardId`, `latencyMs`, `attemptNumber`, `payloadJson`, and immutable `activeSensorySnapshotJson`.
   - Indexed on `(studentId, occurredAt)`, `(sessionId, occurredAt)`, `(eventType, occurredAt)`, and `(studentId, lessonId, occurredAt)` for analytics and reporting queries.
4. **Supabase RLS Everywhere:** Every new table is included in migration `20261227000001_production_rls` and `server/prisma/supabase-rls.sql` with `ENABLE ROW LEVEL SECURITY` and `REVOKE ALL` for `anon`/`authenticated` roles.
5. **Backfill Script:** Provide `server/scripts/backfill-production-upgrade.ts` supporting `--dry-run`, row-count verification, tier derivation from `ageGroup`, `sensoryConfigJson` backfill from legacy `Preference`, and rollback/forward-recovery documentation.

## Consequences

- Zero data loss on upgrade; safe rolling deploys across Vercel functions.
- Deterministic analytics derived solely from persisted events and attempts, with timezone conversion applied at presentation/report boundaries (`Asia/Kuala_Lumpur`).
- Slightly larger schema footprint offset by clean relational boundaries and targeted B-tree indexes.
