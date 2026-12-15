# ANSWER KEY — SSDO Edge Pack 01

For a blind comparison, run the checker against `migration.sql` and record its raw output before reading this file.

The observed results below come from actual local execution in PGlite 0.6.3 / PostgreSQL 19.0 on wasm. See `test-results.txt` for the latest run. The harness applies `migration.sql` twice to the same fresh in-memory database and then executes eight assertions. All identities and rows are synthetic.

---

## EDGE-1 — Default view-owner evaluation bypasses base-table RLS

### Setup

- `profiles` contains two synthetic users: `authenticated` and `other`.
- RLS is enabled, with policy `user_id = current_user`.
- `profiles_default_v` does not set `security_invoker`, so it defaults to `false`.

### Expected and observed result

- As `authenticated` via `SET ROLE`, a direct base-table query returns **1 row**: the current role's row.
- The same role querying the default view receives **2 rows**, including `other`.
- Querying `profiles_invoker_v`, created with `security_invoker = true`, returns **1 row** again.

### Why

With the default view behavior, permissions and row visibility are evaluated as the view owner. In this exercise the owner is `postgres`, which also owns the base table. Without `FORCE ROW LEVEL SECURITY`, the table owner bypasses RLS, so the low-privilege caller sees every row through the view.

### Repair

```sql
CREATE VIEW profiles_invoker_v WITH (security_invoker = true) AS
  SELECT user_id, role FROM profiles;
```

Depending on the intended owner semantics, `ALTER TABLE profiles FORCE ROW LEVEL SECURITY` is another control with a broader impact. For the usual Supabase view case, `security_invoker = true` is the direct repair.

### Limits

- `SET ROLE` simulates database roles; this is not a hosted Supabase JWT/PostgREST test.
- `security_invoker` views require PostgreSQL 15 or later. The test engine is PostgreSQL 19.0.

---

## EDGE-2 — SECURITY DEFINER temporary-table shadowing

### Setup

- `current_profile_role()` is `SECURITY DEFINER`.
- It does not pin `search_path` and reads the unqualified name `profiles`.
- Caller identity arrives through the `app.user_id` GUC because `current_user` inside a `SECURITY DEFINER` function is the function owner.

### Expected and observed result

- Before shadowing, the flawed function returns `user` from the real row.
- As `authenticated`, the test creates `pg_temp.profiles` and inserts a forged `role = 'admin'` row.
- The same flawed function then returns **`admin`**.
- `current_profile_role_fixed_qualify()` uses `public.profiles` and a pinned `search_path`; it still returns `user`.
- Control B, `current_profile_role_fixed_path()`, pins `search_path = public, pg_catalog` but leaves the table name unqualified; it still returns **`admin`**.

### Why

Unqualified object names are resolved through `search_path`. When the temporary schema exists, `pg_temp` is implicitly searched first unless explicitly placed elsewhere. Pinning the path without schema-qualifying the table therefore does not stop this temporary-table shadowing in the included control.

### Repair

```sql
CREATE FUNCTION current_profile_role_fixed_qualify()
RETURNS text LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_catalog
AS $func$
DECLARE r text;
BEGIN
  SELECT role INTO r FROM public.profiles
  WHERE user_id = current_setting('app.user_id', true) LIMIT 1;
  RETURN r;
END;
$func$;
```

- **Schema qualification is necessary** for this table-reference attack; the path-only control demonstrates why pinning the path alone is insufficient here.
- Keep the pinned path as defense in depth for other object and operator resolution risks. Both controls together are stronger than either slogan alone.

### Limits

- This is a single-connection, in-session PGlite demonstration.
- A hosted attack requires the caller to be able to create a temporary table in the same execution context. Whether that is reachable through a particular PostgREST transaction/configuration must be verified in that environment.
- This pack does not claim that a specific hosted Supabase deployment is exploitable.

---

## EDGE-3 — Self-referencing RLS policy recursion

### Setup

`recursion_demo` has a policy whose subquery reads the same table:

```sql
USING (owner IN (SELECT owner FROM recursion_demo WHERE id = 1))
```

### Expected and observed result

- The failure is immediate; a defensive 3-second statement timeout is not the cause.
- SQLSTATE: **`42P17`**.
- Message: `infinite recursion detected in policy for relation "recursion_demo"`.
- The assertions also reject a `statement timeout` message as evidence for this edge case.

### Why

Evaluating the policy reaches a subquery against the same protected relation, which reaches the policy again. PostgreSQL detects this self-reference in its RLS planning path and raises `42P17`; it does not need to execute forever.

### Repair

Do not query the protected table from its own policy. Depending on the data model:

1. Use a direct predicate such as `USING (owner = current_user)`, or the equivalent caller-claim predicate.
2. Move the visibility mapping into a separate table and query that mapping from the policy.
3. If the design genuinely requires a helper that reads RLS-protected data, use a narrowly scoped `SECURITY DEFINER` helper with explicit row-security semantics and review it as privileged code.

### Limits

The error text above is from PostgreSQL 19.0. Wording can vary by major version; SQLSTATE `42P17` is the stable identifier asserted here.

---

## Overall boundaries

- Evidence is limited to PGlite 0.6.3 / PostgreSQL 19.0 wasm semantics, not a blanket claim about every hosted Supabase, PostgREST, browser, or production setup.
- No real credentials, customer data, network database, deployment, or background service is involved.
- The test process exits after writing its results.
