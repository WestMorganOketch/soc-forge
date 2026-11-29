# SOC Forge by SevenWest

SOC Forge is a foundations-first security operations learning platform. Learners investigate synthetic logs in a browser-only SQLite console, practice evidence-based triage, and earn progress, badges, ranks, streaks, and completion certificates. Facilitators manage their own courses and cohorts; administrators review content and govern accounts.

All lab identities, events, hosts, and external-looking addresses are synthetic. The shell is simulated; no real machine, malware, or target is involved.

## Quickstart

Requirements: Node.js 22.13+ (or 20.19+) and Docker Desktop for the local Supabase stack. Database migration tests also run offline with PGlite and need no Docker.

```powershell
npm ci
Copy-Item .env.example .env.local
npm run db:start
npx --yes supabase status -o env
```

Copy the local Supabase API URL, anon key, and service-role key from the status output into `.env.local` as `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. Generate separate random values of at least 32 characters for `ANSWER_ENCRYPTION_KEY`, `ANSWER_DIGEST_KEY`, and `AUTOMATION_WEBHOOK_SECRET`. Set `NEXT_PUBLIC_SITE_URL=http://localhost:3000`.

Apply migrations, seed the two learning paths, and start Next.js:

```powershell
npm run db:reset
npm run seed
npm run dev
```

Open `http://localhost:3000`. To create a demo facilitator, optionally set `DEMO_FACILITATOR_EMAIL` and a private `DEMO_FACILITATOR_PASSWORD` of at least 12 characters before running the seed. The seed never creates a built-in password.

Without Docker or Supabase credentials, run the offline suite with `npm test -- --run`; PGlite applies every migration and verifies database policies and functions. See [local development](docs/LOCAL_DEVELOPMENT.md) for pgTAP and n8n setup.

## Roles and routes

- **Learner:** `/dashboard`, published paths and labs, `/profile`, and `/leaderboard`.
- **Facilitator:** `/facilitator` for owned content, cohorts, assignments, announcements, and scoped reports.
- **Admin:** `/admin` for governance, review, account controls, analytics, audit history, and `/admin/content`.

## Verification

```powershell
npm run typecheck
npm run lint
npm test -- --run
npm run build
npx playwright install chromium
npm run test:e2e
```

Authenticated Playwright journeys require a running Supabase project, seeded test users, and `E2E_LEARNER_EMAIL`/`E2E_LEARNER_PASSWORD`, `E2E_FACILITATOR_EMAIL`/`E2E_FACILITATOR_PASSWORD`, and `E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD`. Quote local password values containing dotenv comment/expansion characters. Browser and live Supabase checks are not replaced by PGlite.

## Deployment

Follow the [free-tier deployment guide](docs/DEPLOYMENT.md). Configure project URLs, Supabase keys, answer-encryption secrets, optional Google OAuth, SMTP/n8n secrets, and callback URLs there. Keep service-role and signing secrets server-side and out of Git.

## Project status

Completed work and environment-dependent verification gaps are tracked in [docs/PROGRESS.md](docs/PROGRESS.md). Architecture, database policy, content, and security details are in `docs/`.
