-- Supabase Security Hardening: Enable Row Level Security (RLS) on every exposed table
-- in the `public` schema. MindSpark accesses PostgreSQL exclusively through its Express +
-- Prisma backend (using the database owner / service role); enabling RLS with no permissive
-- policies for `anon` or `authenticated` denies all accidental direct PostgREST Data API
-- reads and writes by default while allowing the backend Prisma connection to operate normally.

ALTER TABLE "public"."User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AuthIdentity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PasswordResetToken" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Student" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Preference" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."EducatorStudentAccess" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Activity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Assignment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Session" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Attempt" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Response" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."RewardTransaction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."EducatorNote" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Notification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."OAuthHandoff" ENABLE ROW LEVEL SECURITY;

-- Defense in depth on Supabase: also enable RLS on Prisma's internal migrations table
-- if present, and revoke direct table grants from anon/authenticated roles (safe no-op
-- on standalone PostgreSQL / CI containers).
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
