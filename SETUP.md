# Setup

Contracts app: Next.js + Supabase. Built so far: contract creation (manual and spreadsheet import) and the **job board** — list a job, installers send scope, plan and price, you compare and award.

## Run it locally

You need **Docker** for the local database. On a Mac, [OrbStack](https://orbstack.dev) is the lightest option.

```bash
npm install
npm run db:start            # starts Postgres, Auth and Storage; prints the URL and anon key
cp .env.example .env.local  # paste the API URL and anon key it printed
npm run db:reset            # applies migrations + seed data
npm run dev                 # http://localhost:3000
```

Sign in with `admin@peakfriend.test` / `password123`. The seed also has `pm@`, `contractor@` and `client@` users. `contractor@` lands on the installer portal with one open job to bid on. The client account is turned away. That's intended.

## Job board in one minute

1. **Installers** (`/installers`) — add a company and its sign-in email. They sign in at `/login` with that email (leave the password blank for a link) and are linked to their company on first sign-in.
2. **Job board** (`/packages`) — pick a job from a contract, write the installer-facing brief, set a closing date, publish. Every active installer sees every open job. They never see the client, the contract or the street address.
3. **Installer portal** (`/jobs`, `/my-bids`) — scope (included / excluded / assumptions), plan (stages with days, start date, crew) and price (labour / materials / other, ex GST). Drafts stay private until submitted. Bids can be edited until 5pm Melbourne time on the closing date.
4. **Compare and award** (`/packages/<id>`) — bids lowest first, each with the client price after the contract's admin & PM fee. Awarding one declines the rest, closes the listing and moves the job to "awarded".

## Hosted dev database (no Docker needed)

A dev project, **PeakFriend Subcontracting (dev)**, runs in Supabase Sydney (ref `dtkdxbxprbajrcvtqbkp`) with all migrations and the seed data applied. `.env.local` points at it, so `npm run dev` is all you need. The four test accounts share the password in `.env.local` (`DEV_TEST_PASSWORD`), not `password123`. It is test data only — never put real client details in it.

## Checks

```bash
npm test          # parsing, mapping and validation logic (Vitest)
npm run db:test   # database security and transaction tests (pgTAP), needs db:start
npm run typecheck && npm run lint && npm run build
```

CI (`.github/workflows/ci.yml`) runs all of these on every push, including the database tests.

## Where things live

| Path | What |
|---|---|
| `supabase/migrations/` | Schema, row-level security, audit trail, `create_contract` / `stage_import` / `commit_import` |
| `supabase/tests/database/` | Proves contractors, clients and other orgs can't see contracts; imports are all-or-nothing and re-runnable |
| `lib/contracts/` | Money and date parsing, column mapping, HubSpot stage defaults, client matching (pure, tested) |
| `app/(app)/contracts/` | Contracts list, new contract, contract detail, import flow |
| `app/(app)/packages/`, `app/(app)/installers/` | Staff: job board, list a job, bid comparison and award, installer list |
| `app/(portal)/` | Installers: open jobs, bid form, my bids |
| `lib/bids/` | Bid, listing and installer validation; fee calculation (pure, tested) |

## Rules that keep the data sound

- Every write goes through a server action. The browser never writes to tables directly.
- Every table has row-level security. Only your team (admin or PM) of the same organisation can read or write contracts.
- Installers read open listings and their own bids, nothing else. Bids are written only through `save_bid` / `withdraw_bid` / `award_bid` / `decline_bid`, so an installer can't change a bid's status or edit after closing.
- Records can't be linked across organisations. Composite foreign keys block it even if a policy were wrong.
- Multi-table writes run as one database transaction. If any part fails, nothing is saved.
- Every change to clients, sites, contracts, jobs and documents is recorded in `audit_log`, which can't be edited.
- Schema changes are made only as new files in `supabase/migrations/`, never in the Supabase dashboard.

## Production (when ready)

1. Create a **new** Supabase project in **Sydney (ap-southeast-2)** on the Pro plan (point-in-time recovery). Don't use the Padel App project.
2. `supabase link --project-ref <ref>` then `supabase db push` to apply migrations. Do **not** run `seed.sql` in production.
3. Create your team's users in Supabase Auth, then add a row to `organisations` and to `profiles` for each user with role `admin` or `pm`.
4. Deploy to Vercel with `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. In Supabase Auth settings, set the site URL and add `https://<your-domain>/auth/callback` as a redirect URL.
