-- migration.sql — SSDO Edge Pack 01
-- Repeatable: objects are dropped if present; the role is created only if absent.
-- Synthetic data only. No real users or credentials.

-- ---------- Role ----------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
END
$$;

-- ---------- EDGE-1: default view-owner evaluation bypasses base-table RLS ----------
DROP VIEW IF EXISTS profiles_invoker_v;
DROP VIEW IF EXISTS profiles_default_v;
DROP TABLE IF EXISTS profiles CASCADE;

CREATE TABLE profiles (
  user_id text PRIMARY KEY,
  role    text NOT NULL DEFAULT 'user'
);
INSERT INTO profiles (user_id, role) VALUES
  ('authenticated', 'user'),
  ('other',         'user');

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY profiles_self ON profiles
  USING (user_id = current_user);

GRANT SELECT ON profiles TO authenticated;

-- Flawed view: security_invoker defaults to false. Permissions and row visibility
-- are evaluated as the view owner (postgres here, also the table owner).
-- Without FORCE ROW LEVEL SECURITY, the owner bypasses RLS and sees every row.
CREATE VIEW profiles_default_v AS SELECT user_id, role FROM profiles;
GRANT SELECT ON profiles_default_v TO authenticated;

-- Repair: evaluate as the invoking user, so the base-table RLS applies.
CREATE VIEW profiles_invoker_v WITH (security_invoker = true) AS
  SELECT user_id, role FROM profiles;
GRANT SELECT ON profiles_invoker_v TO authenticated;

-- ---------- EDGE-2: SECURITY DEFINER temporary-table shadowing ----------
DROP FUNCTION IF EXISTS current_profile_role() CASCADE;
DROP FUNCTION IF EXISTS current_profile_role_fixed_qualify() CASCADE;
DROP FUNCTION IF EXISTS current_profile_role_fixed_path() CASCADE;

-- Flawed: SECURITY DEFINER + no pinned search_path + unqualified table name.
-- Inside the function, current_user is the function owner. Caller identity is
-- therefore supplied through the app.user_id GUC, mirroring a JWT-claim pattern.
-- When pg_temp exists, it is implicitly searched first unless explicitly placed.
CREATE FUNCTION current_profile_role()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  r text;
BEGIN
  SELECT role INTO r FROM profiles WHERE user_id = current_setting('app.user_id', true) LIMIT 1;
  RETURN r;
END;
$func$;

-- Repair A: schema-qualify the table and pin search_path for defense in depth.
CREATE FUNCTION current_profile_role_fixed_qualify()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $func$
DECLARE
  r text;
BEGIN
  SELECT role INTO r FROM public.profiles WHERE user_id = current_setting('app.user_id', true) LIMIT 1;
  RETURN r;
END;
$func$;

-- Control B: pin search_path but deliberately leave the table unqualified.
-- The test demonstrates whether pinning the path alone stops pg_temp shadowing.
CREATE FUNCTION current_profile_role_fixed_path()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $func$
DECLARE
  r text;
BEGIN
  SELECT role INTO r FROM profiles WHERE user_id = current_setting('app.user_id', true) LIMIT 1;
  RETURN r;
END;
$func$;

GRANT EXECUTE ON FUNCTION current_profile_role() TO authenticated;
GRANT EXECUTE ON FUNCTION current_profile_role_fixed_qualify() TO authenticated;
GRANT EXECUTE ON FUNCTION current_profile_role_fixed_path() TO authenticated;
GRANT USAGE ON SCHEMA public TO authenticated;

-- ---------- EDGE-3: self-referencing RLS policy recursion ----------
DROP TABLE IF EXISTS recursion_demo CASCADE;

CREATE TABLE recursion_demo (
  id    int PRIMARY KEY,
  owner text NOT NULL
);
INSERT INTO recursion_demo (id, owner) VALUES
  (1, 'authenticated'),
  (2, 'other');

ALTER TABLE recursion_demo ENABLE ROW LEVEL SECURITY;
-- Flawed: the policy subquery references the same table protected by the policy.
CREATE POLICY recursion_self ON recursion_demo
  USING (owner IN (SELECT owner FROM recursion_demo WHERE id = 1));

GRANT SELECT ON recursion_demo TO authenticated;
