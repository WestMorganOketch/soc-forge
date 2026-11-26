# Decisions

## Product and implementation choices

- **Identity:** The platform's unique identity is **SevenWest**; the product is presented as SOC Forge by SevenWest.
- **Initial scope:** Build a usable, secure foundations-first vertical slice before breadth. Do not claim unmet phase acceptance criteria as complete.
- **Deployment:** Prefer Supabase + Vercel free tiers for the simplest documented deployment; keep n8n self-hosted via Docker Compose. Free quotas are subject to provider changes.
- **Lab runtime:** Browser-only tools operate on synthetic, bundled/static datasets. The shell is a simulation, not an operating-system shell.
- **Answer checking:** Canonical answers and salts stay server-only. Use a server-side pepper or per-user HMAC derivation for dynamic flags; salted hashes alone do not safely support numeric-range and regex verification, so such types require narrowly scoped server-only verification metadata and must never be returned to clients.
- **Content portability:** Course content and synthetic datasets should be versionable in the repository and seedable idempotently.
- **Unspecified design choices:** Choose accessible, responsive UI defaults and minimal dependencies. Avoid paid services and avoid hosting vulnerable machines.
- **Repository safety:** The provided `sec-lab` directory was empty and is nested in an existing home-directory Git repository containing unrelated changes. Work is isolated in a nested Git repository in `sec-lab`; do not stage or commit any parent-repository files.
- **Gamification ranks:** Rank is derived from the learner's available points (earned solve points minus hint costs), so it cannot drift from the ledger: Script Kiddie (0), Analyst Trainee (100), Tier 1 (500), Tier 2 (1,500), Tier 3 (3,500), and SOC Lead (7,000).
- **Gamification events:** A UTC day with a completed lesson or lab attempt counts as activity. Current streak includes today, or yesterday when activity has not yet occurred today. Badges are seeded by stable slug and awarded once.
- **Path completion:** A path is complete when all its published lessons are marked complete and all its published labs are solved. Empty paths do not issue certificates.
- **Certificate privacy:** Each user/path pair has one random, non-guessable verification token. Public verification discloses only the learner's public username, published path title, and issue date; the PDF is generated server-side.
- **Local database verification:** Use the Supabase CLI local stack (`supabase start`, `supabase db reset`, `supabase test db`) as the supported migration and database-test path. It requires Docker but no cloud project or credentials.
- **Facilitator authorization:** Facilitators own their authored content; review/publish transitions are admin-controlled when review is required. Cohort queries always constrain both facilitator ownership and membership. Learner role remains the default and cannot self-promote.

## Deferred production prerequisites

OAuth credentials, Supabase project URL/keys, email SMTP or Resend credentials, a webhook signing secret, and deployment domains must be supplied by the operator. Local development may use Supabase CLI/Docker; no secrets are checked in.
