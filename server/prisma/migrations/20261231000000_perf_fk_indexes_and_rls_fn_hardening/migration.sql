-- Additive performance & security hardening migration:
-- 1. Add covering indexes for the 5 unindexed foreign keys flagged by Supabase Performance Advisor.
-- 2. Restrict EXECUTE on Supabase's internal SECURITY DEFINER event trigger function `public.rls_auto_enable()`
--    when present (guarded for local CI PostgreSQL where the Supabase helper function does not exist).

CREATE INDEX IF NOT EXISTS "Attempt_activityId_idx" ON "Attempt"("activityId");
CREATE INDEX IF NOT EXISTS "IepGoal_createdById_idx" ON "IepGoal"("createdById");
CREATE INDEX IF NOT EXISTS "StudentRewardGoal_catalogItemId_idx" ON "StudentRewardGoal"("catalogItemId");
CREATE INDEX IF NOT EXISTS "VisualSchedule_createdById_idx" ON "VisualSchedule"("createdById");
CREATE INDEX IF NOT EXISTS "VisualScheduleItem_activityId_idx" ON "VisualScheduleItem"("activityId");

DO $$
BEGIN
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL
     AND EXISTS (
       SELECT 1
       FROM pg_proc p
       WHERE p.oid = to_regprocedure('public.rls_auto_enable()')
         AND pg_get_userbyid(p.proowner) = current_user
     )
  THEN
    REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM authenticated;
    END IF;
  END IF;
END
$$;
