-- Standalone idempotent Supabase RLS verification & hardening script.
-- Safe to run in the Supabase SQL Editor after migrations (also applied automatically
-- by Prisma migrations 20261225000001_enable_rls and 20261227000001_production_rls).

ALTER TABLE "public"."User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."RefreshToken" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AuthIdentity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PasswordResetToken" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Student" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StudentTierAudit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Preference" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SensoryProfileAudit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."EducatorStudentAccess" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Activity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Assignment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Session" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Attempt" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Response" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."LearningEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."CurriculumFramework" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."CurriculumStandard" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."IepGoal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ActivityCurriculumMap" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."LessonAsset" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."VisualSchedule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."VisualScheduleItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClassroomCommand" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClassroomCommandAck" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."RewardCatalogItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StudentRewardGoal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."HomePracticeActivity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SchoolSetting" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."RewardTransaction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."EducatorNote" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Notification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."OAuthHandoff" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StudentTokenBoard" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."EducatorPraise" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."LearnerMoodCheckIn" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."CaregiverNote" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ShiftHandoverNote" ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = '_prisma_migrations'
  ) THEN
    EXECUTE 'ALTER TABLE "public"."_prisma_migrations" ENABLE ROW LEVEL SECURITY';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon';
    EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated';
    EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated';
  END IF;
END
$$;

-- Verification query (all rows should report rowsecurity = true):
-- SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;
