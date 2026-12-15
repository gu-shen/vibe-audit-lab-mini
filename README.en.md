# vibe-audit-lab-mini

[Open the public evidence center](https://gu-shen.github.io/vibe-audit-lab-mini/)

Teaching lab: a Next.js 14 / Supabase / Stripe demo app that **deliberately contains 5 real flaws**, built for re-verifying security-audit skills and for teaching demos.

> Warning: this repository is an intentional "vulnerability lab". **Do not deploy it to any public environment. Do not copy its patterns into real projects.** All keys, credentials and card numbers are masked example values — no real secrets exist here.

## Quick start

```bash
npm install
npm run dev
```

Open http://localhost:3000 for the flaw map, or http://localhost:3000/lab for the interactive demo console.

The app runs in `DEMO_MODE` by default (a local in-memory simulation layer), with behavior strictly aligned to the flawed schema in `supabase/migrations/001_init.sql`. It does **not** require any real Supabase project or Stripe account, and it makes no external network calls. To connect real services, copy `.env.example` to `.env.local` and fill in your own test project credentials (use a disposable test project only).

## The 5 deliberately planted flaws

| ID | Flaw | Location | Severity (see AUDIT-REPORT.en.md) |
|---|---|---|---|
| VULN-1 | `notes` table has RLS disabled; two accounts can read each other's rows | `supabase/migrations/001_init.sql`, `lib/mockDb.js`, `app/api/notes/route.js` | P0 |
| VULN-2 | `export_all_profiles()` is SECURITY DEFINER with no caller check, bypassing RLS | `supabase/migrations/001_init.sql`, `app/api/admin/export/route.js` | P0 |
| VULN-3 | service_role key hardcoded in a frontend module, shipped in the browser bundle (masked example) | `lib/supabaseClient.js` (imported by `app/lab/page.jsx`) | P0 |
| VULN-4 | Stripe webhook with no signature verification and no idempotency; replayed events get credited twice | `app/api/webhooks/stripe/route.js` | P0 |
| VULN-5 | `uploads` storage bucket is public; anonymous requests can list and download all files | `supabase/migrations/001_init.sql`, `lib/mockStorage.js`, `app/api/files/` | P1 |

For the full audit report (P0–P3 grading, doesn't-need-fixing list, three-layer conclusion, reproduction steps and fix suggestions for each flaw) see **[AUDIT-REPORT.en.md](./AUDIT-REPORT.en.md)**.

## Directory layout

```
app/                    Next.js App Router pages and API routes
  page.jsx              Flaw-map homepage
  lab/page.jsx          Interactive demo console (client component)
  api/notes/            VULN-1 demo endpoint
  api/admin/export/     VULN-2 demo endpoint
  api/webhooks/stripe/  VULN-4 demo endpoint
  api/files/            VULN-5 demo endpoints (list + download)
lib/                    Data simulation layer and (flawed) Supabase client
supabase/migrations/    Flawed SQL schema (static evidence for VULN-1/2/4/5)
```

## Want the same audit on your app?

This lab is free and always will be. What is paid is running the same audit on **your** application — a real AI-built app (Lovable / Bolt / Supabase stack) heading toward real users.

Three fixed tiers, **audit only — no fixes included**:

| Tier | Price | Turnaround | What you get |
|---|---|---|---|
| Starter | $299 | 48–72h | Full-repo audit, prioritized fix list, "doesn't need fixing" list |
| Standard | $390 | 72h | Starter + hands-on two-role privilege testing, every P0/P1 with reproduction steps and fix effort estimates |
| Advanced | $490 | 96h | Standard + one re-verification pass after fixes, 7 days of written Q&A |

- **30-day full credit**: if you proceed with a fix package within 30 days, the audit fee is deducted from it in full.
- **No lock-in**: everything delivered is yours — the report, the checklists, the reproduction steps. You won't need me to understand or fix your own app.
- **Written only**: all communication in writing, so scope, findings and terms stay on record.

Booking and payment go through the Upwork Project Catalog (escrow-protected): [A security and launch audit of your Lovable or Bolt app](https://www.upwork.com/services/product/development-it-a-security-and-launch-audit-of-your-lovable-or-bolt-app-2129181513847433712)
