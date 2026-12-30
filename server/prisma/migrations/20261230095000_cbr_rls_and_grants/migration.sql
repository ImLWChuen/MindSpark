-- Enable Row Level Security on the five learner/CBR tables added in
-- 20261230094000_cbr_p0_sync_and_source and 20261230094500_cbr_p2_workflows,
-- and revoke Data API privileges from anon and authenticated when those roles exist.

ALTER TABLE "public"."StudentTokenBoard" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."EducatorPraise" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."LearnerMoodCheckIn" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."CaregiverNote" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ShiftHandoverNote" ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON TABLE "public"."StudentTokenBoard", "public"."EducatorPraise", "public"."LearnerMoodCheckIn", "public"."CaregiverNote", "public"."ShiftHandoverNote" FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON TABLE "public"."StudentTokenBoard", "public"."EducatorPraise", "public"."LearnerMoodCheckIn", "public"."CaregiverNote", "public"."ShiftHandoverNote" FROM authenticated';
  END IF;
END
$$;
