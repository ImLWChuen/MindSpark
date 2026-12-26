-- Additive migration: per-educator email notification preferences on public."User".
-- Instant metadata-only operation on PostgreSQL 11+; RLS remains enabled on public."User".

ALTER TABLE "public"."User"
  ADD COLUMN "emailNotificationsEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "emailSessionCompleted" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "emailRewardUnlocked" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "emailObservationAdded" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "emailAssignmentUpdated" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "emailWeeklyReportReady" BOOLEAN NOT NULL DEFAULT true;
