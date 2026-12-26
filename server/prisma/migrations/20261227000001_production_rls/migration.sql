-- Enable Row Level Security on all newly introduced MindSpark production tables
-- and revoke direct PostgREST anon/authenticated privileges.

ALTER TABLE "public"."RefreshToken" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StudentTierAudit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SensoryProfileAudit" ENABLE ROW LEVEL SECURITY;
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

DO $$
BEGIN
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
