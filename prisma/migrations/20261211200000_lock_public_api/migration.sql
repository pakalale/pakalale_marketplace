-- Supabase's Data API lets anyone holding the public (publishable) key read and
-- change tables through the `anon` and `authenticated` roles. The app never uses
-- that API: it reads the database through Prisma as the table owner, which row
-- level security doesn't restrict, and realtime checks channels through the
-- security-definer function `realtime_topic_allowed`. So shut the API roles out
-- of every table. Only the `anon`/`authenticated` roles lose access.

-- With RLS on and no policies, the API roles see no rows even if a grant returns.
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;

-- The roles exist only on Supabase, so skip this on a plain PostgreSQL database.
DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', api_role);
      IF to_regprocedure('public.enforce_location_tree()') IS NOT NULL THEN
        EXECUTE format('REVOKE EXECUTE ON FUNCTION public.enforce_location_tree() FROM %I', api_role);
      END IF;
      -- Tables that later migrations create start out closed too.
      EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM %I', api_role);
      EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', api_role);
      EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM %I', api_role);
    END IF;
  END LOOP;
END $$;

-- Realtime runs this as `authenticated`, so it must stay callable by that role.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated')
     AND to_regprocedure('public.realtime_topic_allowed(text)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.realtime_topic_allowed(text) TO authenticated;
  END IF;
END $$;
