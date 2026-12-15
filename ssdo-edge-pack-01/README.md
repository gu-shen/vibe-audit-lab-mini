# SSDO Edge Pack 01

An own-audit, local SQL exercise: three PostgreSQL/RLS edge cases with executable evidence. This is not a client project, an online service, or a claim about a production incident.

## For a blind checker run

Give the checker **`migration.sql` only** first. Keep `ANSWER-KEY.md` closed until the raw output has been recorded. The answer key separates observed results from fixes and limitations.

## Edge cases

- **EDGE-1 — View-owner evaluation:** a default view exposes rows that the underlying table's RLS hides; `security_invoker = true` restores caller-side evaluation.
- **EDGE-2 — `SECURITY DEFINER` object resolution:** a same-name temporary table shadows `public.profiles`. Pinning `search_path` alone does not stop the shadowing in the included control; schema qualification is the fix that holds.
- **EDGE-3 — Self-referencing RLS policy:** PostgreSQL immediately raises SQLSTATE `42P17` for infinite recursion in the policy; the result is not a statement timeout.

## Re-run locally

Requires Node.js 18 or later.

```bash
npm ci
npm test
```

The test command runs `node run-tests.mjs`, applies `migration.sql` twice to the same fresh in-memory database, executes eight assertions, and writes `test-results.txt`. Exit code 0 means all assertions passed; any failed assertion produces a non-zero exit code.

## Files

| File | Purpose |
|---|---|
| `migration.sql` | Repeatable schema, role, synthetic rows, flawed objects, repair objects, and controls |
| `run-tests.mjs` | Executes the migration twice and asserts the observed behavior |
| `test-results.txt` | Output from the latest actual local run |
| `ANSWER-KEY.md` | Expected findings, observed results, fixes, and limitations |
| `package.json` / `package-lock.json` | One pinned runtime dependency: `@electric-sql/pglite@0.6.3` |

## Boundaries

- Tested with PGlite 0.6.3 / PostgreSQL 19.0 on wasm. This does not prove identical behavior in every hosted Supabase/PostgREST configuration; retest there before making deployment-specific claims.
- All rows and identities are synthetic. No credentials, real users, customer data, external database, deployment, or background service is used.
- `SET ROLE` simulates database roles; it does not test a browser UI or a hosted JWT/PostgREST flow.
- This pack is test material for an honest checker comparison, not a certification, partnership, or endorsement.
