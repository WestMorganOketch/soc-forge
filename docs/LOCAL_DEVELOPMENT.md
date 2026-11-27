# Local development and database checks

## Requirements

- Node.js 22.13 or newer (or Node 20.19 or newer).
- Docker Desktop running for the local Supabase stack.
- No cloud Supabase project or cloud credentials are needed to apply migrations or run database tests.

## Start the local stack

From the repository root:

```powershell
npm ci
npm run db:start
npm run db:reset
npm run db:test
```

`db:reset` applies all committed migrations to the local database. `db:test` runs the pgTAP assertions under `supabase/tests/database/`. They cover rank derivation, badge awards, UTC activity tracking, certificate eligibility/idempotence, public verification data, leaderboard totals, facilitator ownership, and cohort-only learner reporting.

Run `npm test` for the no-Docker PGlite verification suite. It applies every SQL migration in filename order to an in-process PostgreSQL WASM database, tracks applied filenames so repeat runs do not reapply DDL, verifies the migration-seeded rank and badge catalogs, exercises learner/facilitator/admin RLS boundaries, and tests private answer storage plus gamification and certificates. PGlite does not emulate Supabase Auth or Storage: the suite creates minimal `auth.users`, `auth.uid()`, `auth.role()`, `storage.buckets`, and `storage.objects` shims and loads the real `pgcrypto` PGlite extension. It does execute the actual PostgreSQL migrations and RLS policies. The retained pgTAP tests remain available for the full Supabase local stack/CI.

To run the Next.js app against local Supabase, run `npx --yes supabase status -o env` and copy the local API URL, anon key and service-role key into `.env.local` as `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`. Add independent random values of at least 32 characters for `ANSWER_ENCRYPTION_KEY`, `ANSWER_DIGEST_KEY` and `AUTOMATION_WEBHOOK_SECRET`, and set `NEXT_PUBLIC_SITE_URL=http://localhost:3000`. Never commit `.env.local`.

Run `npm run seed` after populating `.env.local` to seed the example content and the idempotent badge catalog.
To provision a demo facilitator at the same time, also set `DEMO_FACILITATOR_EMAIL` and a private `DEMO_FACILITATOR_PASSWORD` of at least 12 characters. The seed script will not create a known/default password.

Administrators can manage courses at `/admin/content`, export a content JSON bundle, or import a bundle. Exports intentionally omit private answers and hint text. Before importing, add `answerRule` for each question and `privateText` for each hint to the bundle; the import action validates and stores these using the private database routines, keeps all imported content as drafts, and does not import dataset objects. Upload JSON datasets again from the admin content manager. Do not commit import files containing canonical answers.

Stop the local stack with `npm run db:stop`.
