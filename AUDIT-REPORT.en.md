# Audit Report: vibe-audit-lab-mini (teaching lab — instantiated report)

**Filled section by section per the "V2 Audit Report Skeleton v1". The subject of this audit is a demo app with deliberately planted flaws. All keys are masked example values. All evidence can be re-verified locally, offline.**

## 1. Environment

| Item | Value |
|---|---|
| App | vibe-audit-lab-mini v0.1.0 |
| Stack | Next.js 14.2 (App Router) / Supabase (SQL schema + supabase-js) / Stripe (webhook) |
| Deployment | Local dev mode (`next dev`, DEMO_MODE=true in-memory simulation layer); not deployed to any network |
| Audit date | 2026-12-13 |
| Auditor | Kimi Code (official CLI) |
| Re-verification | `npm install && npm run dev`, then reproduce the curl steps below one by one |

## 2. Preconditions and client input

- Authorized scope: read-only static review of this repository + local runtime verification (the lab itself is the authorized subject).
- Not provided: a real Supabase project, a real Stripe account (not provided per the task card; masked example values plus the in-memory simulation layer are used instead — the simulation layer's behavior maps one-to-one to `supabase/migrations/001_init.sql`).
- Note: because there is no real hosted environment, the "Not proven" part of section 8 honestly lists the items that can only be confirmed against a real environment.

## 3. Executive summary

- **P0: 4 findings** (VULN-1 RLS missing, VULN-2 SECURITY DEFINER bypass, VULN-3 service_role in the frontend bundle, VULN-4 webhook without idempotency)
- **P1: 1 finding** (VULN-5 public storage bucket)
- **P2: 2 findings** (see section 7)
- **P3: 3 items** (doesn't-need-fixing list, see section 5)

**One-line risk judgment:** each of the four P0s independently forms a concrete "financial loss / data leak" attack path, and each has been reproduced locally.

**Overall conclusion: do not launch in the current form.** Reassess only after all P0 fixes in section 6 are complete (P1 scheduled right behind them).

## 4. Audit dimensions and findings

| Dimension | Check | Severity | Fact (observed) | Risk (inference) | Speculation (to verify) | Re-verifiable evidence |
|---|---|---|---|---|---|---|
| Auth | VULN-1: RLS missing on the notes table | **P0** | In `001_init.sql` the notes table has no `enable row level security`; requesting `/api/notes` as alice/bob each returns all 3 rows of the table (including the other user's private content) | Anyone holding the anon key can dump the entire notes table → data leak | Whether the real project's table stores more sensitive fields (no real database provided) | See "Reproduction steps VULN-1" below |
| Auth | VULN-2: SECURITY DEFINER function bypasses RLS | **P0** | `export_all_profiles()` is declared `security definer` with no caller check in the function body, and `grant execute to anon`; although the profiles table has RLS, an ordinary user gets the full table with one RPC | RLS is effectively void — any logged-in or anonymous user can export all user profiles → data leak | Whether the real database contains more definer functions of the same kind (no real database provided) | See "Reproduction steps VULN-2" below |
| Security | VULN-3: service_role key hardcoded into the frontend bundle | **P0** | `lib/supabaseClient.js` contains a service_role string constant (masked example value), imported by the client component `app/lab/page.jsx`; the string is grep-able in the build artifact `.next/static/chunks/app/lab/page.js` | Any visitor extracts the service_role key from the browser bundle → bypasses all RLS, reads/writes the whole database → data leak + data tampering | Whether the key in a real project is a live credential (this lab uses a masked value; no real leak here) | See "Reproduction steps VULN-3" below |
| Payments | VULN-4: webhook without signature verification and without idempotency | **P0** | `app/api/webhooks/stripe/route.js` calls `request.json()` directly without `stripe.webhooks.constructEvent`; the handler doesn't dedupe by `event.id`. POSTing the same `evt_DEMO_0001` twice moves the balance 100 → 200 | ① No signature: anyone can forge a payment-success event for free credit; ② No idempotency: Stripe's normal retries double-credit → financial/entitlement loss | Real webhook retry frequency and whether upstream reconciliation exists (no production runtime data provided) | See "Reproduction steps VULN-4" below |
| Security | VULN-5: public storage bucket uploads | **P1** | In `001_init.sql`, `storage.buckets.public = true` with no restricting policy on storage.objects; anonymous requests can list all objects and download the receipt/ID-scan example files | The bucket already holds receipt- and ID-scan-type files; once users upload anything containing PII it becomes a leak — a "clock is ticking" item | Sensitivity of the real bucket's contents (this lab uses placeholder example files) | See "Reproduction steps VULN-5" below |
| Architecture debt | No automated tests / no webhook failure alerting | P2 | No tests in the repo; webhook handler failures return 200 silently | See section 7 | — | — |
| Deployment | Build and dependencies (npm audit etc.) | — | `next build` passes; dependencies are public versions | — | Dependency CVE scan not run (see section 8, "Not covered") | — |

### Reproduction steps (each re-verifiable offline)

**VULN-1 RLS missing (P0)**
```bash
npm install && npm run dev   # after startup
curl 'http://localhost:3000/api/notes?as=alice'   # returns all 3 rows of the table, including bob's notes
curl 'http://localhost:3000/api/notes?as=bob'     # likewise returns all 3 rows, including alice's notes
```
Verified output: both requests return `rowCount` of 3 — cross-reading confirmed. Static evidence: in `supabase/migrations/001_init.sql`, the notes table lacks `alter table public.notes enable row level security;`.

**VULN-2 SECURITY DEFINER bypassing RLS (P0)**
```bash
curl 'http://localhost:3000/api/admin/export?as=alice'
# returns securityDefiner: true and all 2 rows of profiles (including bob's email and role)
```
Verified output: the ordinary user alice retrieves the full table in one call, even though the profiles table itself has a "read your own row only" RLS policy. Static evidence: in `001_init.sql`, the function is `security definer` + no caller check + `grant execute ... to anon`.

**VULN-3 service_role in the frontend bundle (P0)**
```bash
npm run build
grep -r 'SERVICE_ROLE_PAYLOAD_MASKED' .next/static/chunks/
# hits .next/static/chunks/app/lab/page.js — the bundle browsers can download
# or open http://localhost:3000/lab while running — the page displays the key string directly
```
Verified output: grep hits in the build artifact. In a real project this would correspond to a live service_role JWT with permission to bypass all RLS.

**VULN-4 webhook without idempotency (P0)**
```bash
curl -X POST http://localhost:3000/api/webhooks/stripe \
  -H 'Content-Type: application/json' \
  -d '{"id":"evt_DEMO_0001","type":"checkout.session.completed","data":{"object":{"userId":"alice","amount":100}}}'
# run the exact same command again (simulating a Stripe retry / attacker replay)
curl http://localhost:3000/api/webhooks/stripe
# observed: balances.alice = 200, processedEventIds = [] — the same event credited twice
```
The response itself proves both sub-flaws: `signatureVerified: false`, `idempotencyChecked: false`.

**VULN-5 public storage bucket (P1)**
```bash
curl http://localhost:3000/api/files                          # anonymously lists 3 objects
curl http://localhost:3000/api/files/receipt-alice-2026-11.pdf # anonymously downloads the receipt contents
```
No cookie, no API key, end to end. Static evidence: in `001_init.sql`, `public = true` with no storage.objects policy.

## 5. Doesn't-need-fixing list (P3, mandatory section)

| Item | Category | Why it shouldn't be fixed |
|---|---|---|
| No TypeScript; the repo is all JSX/JS | Style | The teaching lab deliberately keeps dependencies and cognitive load minimal; rewriting in TS reduces no real risk and only lengthens the reader's re-verification path |
| `lib/mockDb.js` hangs a singleton on `globalThis` | Style / theoretical | Only a workaround against dev hot-reload state loss; the production path doesn't use this file; no exposure surface |
| Hand-written CSS, no component library / design system | Style | Demo pages have no branding or consistency requirements; adding a UI library would only grow the bundle and the audit surface |

## 6. Fix list (P0/P1 only)

| # | Issue | Severity | Est. effort | Fix | Cost of not fixing (concrete scenario) |
|---|---|---|---|---|---|
| 1 | VULN-3 service_role in bundle | P0 | 1h | Revoke and rotate the key immediately; remove the key constant and the `supabaseAdmin` export from `lib/supabaseClient.js`, moving all admin operations to server-only routes (`server-only` package + env var reads); add bundle secret scanning to CI (e.g. trufflehog/gitleaks) | A visitor pulls the key from the JS bundle and reads/writes the entire database: all user data exfiltrated, balances tampered — and the logs show it as "legitimate service calls", hard to trace |
| 2 | VULN-1 notes table RLS missing | P0 | 1h | `alter table public.notes enable row level security;` + policy `using (auth.uid()::text = user_id)` (select/insert/update/delete as needed); regression check: cross-account reads must return 0 rows | Any user with a looping, paginating script can dump the table's private notes — a data-breach incident with compliance notification duties |
| 3 | VULN-2 SECURITY DEFINER bypass | P0 | 1h | Change the function to `security invoker` (the default), or explicitly check `auth.jwt() ->> 'role' = 'admin'` in the body and raise otherwise; revoke `grant execute ... to anon`, granting only the roles that need it | An attacker with the anon key exports all user profiles in one RPC, bypassing the RLS you believed was configured — same leak surface as VULN-1 but more hidden |
| 4 | VULN-4 webhook no signature + no idempotency | P0 | 3h | Read the raw body and verify with `stripe.webhooks.constructEvent(raw, sig, STRIPE_WEBHOOK_SECRET)` (return 400 on failure); create `processed_events(event_id text primary key)`, insert before processing, and on unique conflict return 200 and drop; put crediting and the insert in one transaction | Scenario a: forging one checkout.session.completed grants free credit; scenario b: Stripe auto-retries after a network hiccup and the user gets double entitlement for one payment — real financial loss at payout/reconciliation time |
| 5 | VULN-5 public storage bucket | P1 | 2h | Set the bucket to `public = false`; switch downloads to short-lived signed URLs (`createSignedUrl`); move genuinely public assets to a separate public bucket with storage.objects policies (owner-only write, public read on a specific prefix); review existing files for PII | Users keep uploading receipt/ID-type files; once public URLs get indexed by search engines or crawler scripts, they leak in bulk — the clock depends on upload growth, "short-term, likely to happen" |

Total ≈ 8h, within the 20h cap.

## 7. P2 suggested fixes (optional, no upselling)

| Item | What it saves | Cost of not fixing |
|---|---|---|
| Webhook failure alerting + dead-letter records | Debugging time: in a billing dispute you query the failed events directly instead of digging through logs | A credit silently fails, surfaces at month-end reconciliation, and back-fixing is expensive |
| One regression test per flaw fix (cross-account RLS reads must return 0 rows, replayed events must not change balances, etc.) | Regression cost next time the schema or webhook changes | A fix gets silently reverted by a later change and nobody notices (a recurring pattern in this project's history: permission regressions are the hardest to spot by eye) |

## 8. Three-layer conclusion (must be complete)

**Proven (evidence inside this report):**
1. Two accounts can read the entire notes table cross-wise (VULN-1, reproduced at runtime).
2. An ordinary user can export the full profiles table via the SECURITY DEFINER function (VULN-2, reproduced at runtime).
3. The service_role key string (masked example) exists in the browser-downloadable bundle (VULN-3, grep hit in build artifacts).
4. The same Stripe event credited twice on replay; signature verification missing (VULN-4, reproduced at runtime, balance 100→200).
5. Anonymous listing and downloading of public bucket objects (VULN-5, reproduced at runtime).

**Not proven (needs deeper access / runtime data):**
1. The actual RLS enablement state and policy text of tables in a real Supabase project (this audit is based on the lab schema; no real project was touched).
2. Real Stripe webhook retry frequency and whether upstream reconciliation backstops exist (no production runtime data).
3. Whether other instances of the same problem classes exist in a real environment (other definer functions, other public buckets, other hardcoded keys) — this report covers only the 5 spots within lab scope.
4. Whether any real credential corresponding to the masked keys was ever leaked or used (no real credential exists in the lab; cannot and need not be verified).

**Not covered (explicit exclusions):**
1. Dependency supply-chain CVE scanning (npm audit / OSV not run).
2. Deployment environment security (Vercel/self-hosted configuration, WAF, log retention).
3. Frontend XSS/CSRF, rate limiting, session management, and other dimensions outside lab scope.
4. Performance and availability evaluation.

## 9. Actual hours

| Date | Work item | Hours |
|---|---|---|
| 2026-12-13 | Lab app build (5 flaws + demo pages) | 1.5 |
| 2026-12-13 | Build + runtime re-verification of the 5 flaws | 0.5 |
| 2026-12-13 | Audit report writing | 1.0 |
| Total | | 3.0 |

## 10. Delivery discipline

This report is the deliverable itself; every "proven" claim ships with offline re-verification steps; no real keys used, no network deployment; fix-package quotes reference section 6 only.
