# Free-tier deployment guide

Provider free plans, usage quotas, and eligibility change; verify current terms before launch. The app can run on a hosted Supabase project and a free Next.js host. n8n is optional and should be self-hosted on a trusted machine or server; software is free, but always-on compute may not be.

## Suggested free/open-source services

| Component | Free option | Cost notes |
| --- | --- | --- |
| PostgreSQL, Auth, private object storage | Supabase Free | No charge within current limits; review database pausing, storage, egress, and backup limits. |
| Next.js app | Vercel Hobby or another compatible free Next.js host | Confirm usage and commercial-use terms. A provider subdomain avoids domain cost. |
| Email | SMTP from a provider with a suitable free allowance (for example, Resend SMTP) | Optional; quotas and sender verification vary. |
| Workflow automation | Self-hosted n8n with the included Docker Compose stack | n8n is free/open source; a local workstation is free to operate but is not always on. Hosted compute may cost money. |
| Google sign-in | Google OAuth | No direct charge expected; provider consent and verification requirements still apply. |

These are not guarantees of zero cost: exceeding free allowances, adding a domain, or using managed always-on services can incur charges.

## 1. Create Supabase project

1. Create a Supabase project and save its database password in a password manager.
2. In **Project Settings → API**, copy the project URL, anon/public key, and service-role key.
3. Configure Auth email settings and the public site URL. Add the deployed site and local URL to the allowed redirect URLs.
4. Apply migrations from the repository root with the Supabase CLI:

   ```powershell
   npx --yes supabase login
   npx --yes supabase link --project-ref YOUR_PROJECT_REF
   npx --yes supabase db push
   ```

5. Inspect the migration plan and project status before pushing. Run the pgTAP suite against a local Supabase stack first where possible:

   ```powershell
   npm run db:start
   npm run db:reset
   npm run db:test
   ```

6. Set the required environment variables on the Next.js host:

   | Variable | Exposure | Purpose |
   | --- | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Public | Supabase project API URL. |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | Supabase anon/publishable key; RLS remains mandatory. |
   | `SUPABASE_SERVICE_ROLE_KEY` | **Server-only** | Privileged server and seed operations. Never use a `NEXT_PUBLIC_` prefix. |
   | `ANSWER_ENCRYPTION_KEY` | **Server-only** | Encrypts private canonical answer rules; use a random value of at least 32 characters. |
   | `ANSWER_DIGEST_KEY` | **Server-only** | Protects attempt digests; use a separate random value of at least 32 characters. |
   | `NEXT_PUBLIC_SITE_URL` | Public | Canonical deployed origin, such as `https://soc-forge.example`. |
   | `AUTOMATION_WEBHOOK_SECRET` | **Server-only** | At least 32 random characters; required by signed n8n endpoints. |

   Generate independent secrets and keep the values in the host's encrypted environment-variable store. Do not copy production secrets into local, preview, or test environments. Back up these keys securely: losing answer keys or database data without the matching encryption key may prevent answer verification.

7. Seed catalog content only after migrations and Storage bucket policies are ready:

   ```powershell
   npm run seed
   ```

   The seed publishes both paths and uploads synthetic datasets. It sends canonical answer rules and private hint text through service-only database functions; it does not put them in learner-facing dataset JSON.

## 2. Configure Google OAuth (optional)

1. Create a Google OAuth client for a web application.
2. Add the Supabase callback URL shown by the Supabase Auth provider setup, usually `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`, to Google's authorized redirect URIs.
3. Configure the Google client ID and secret in Supabase Auth's Google provider settings.
4. Add the deployed app callback URL `https://YOUR_APP_HOST/auth/callback` to Supabase's allowed redirect URLs. Also retain `http://localhost:3000/auth/callback` for local work.
5. Test sign-in, sign-out, and a denied/expired session using a non-production account.

OAuth client secrets belong in Supabase's provider settings, not the Next.js client bundle.

## 3. Deploy the Next.js app

1. Import the repository into Vercel or another supported Next.js host.
2. Set the project root to the repository root. Use `npm ci` and `npm run build`.
3. Set the Supabase URL and anon key as public variables. Set the service-role, answer, digest, and automation secrets as server-only variables.
4. Set `NEXT_PUBLIC_SITE_URL` to the final HTTPS origin and update Auth redirect URLs.
5. Keep preview and production projects/secrets separate. Restrict who can view deployment logs and change environment variables.
6. After deployment, verify login, dashboard, one lesson, one lab dataset, hint unlock, answer check, leaderboard, and certificate verification with dedicated accounts.

No Supabase service-role key should be present in browser JavaScript, client requests, Git, screenshots, workflow exports, or logs.

## 4. Configure email and n8n (optional)

1. Use a provider with SMTP credentials and a verified sender. Configure SMTP only as an n8n credential named **SOC Forge SMTP**.
2. Generate independent `N8N_DB_PASSWORD` and `N8N_ENCRYPTION_KEY` values. Keep `AUTOMATION_WEBHOOK_SECRET` identical in the app host and n8n; rotate it in both places together.
3. For local use, configure `.env` and follow [the n8n setup](../automation/n8n/README.md).
4. For a remote deployment, set `SOC_FORGE_APP_URL` to the public HTTPS app origin and run n8n on a secured, trusted host. The included Compose file binds its editor to loopback; do not expose port 5678 directly to the internet.
5. Import and activate the three workflows, test a facilitator review event and a scheduled enqueue, then check delivery acknowledgements and failed outbox rows.

n8n workflows can read the signing secret to create HMAC requests. Limit editor and workflow-write access to trusted operators. n8n never needs the Supabase service-role key.

## 5. Operations and cost controls

- Review provider usage, database/storage quotas, email limits, and deployment logs regularly. Set billing alerts where available.
- Keep backups of database content, uploaded datasets, and required encryption/signing secrets. Test restoring in a separate project.
- Apply reviewed migrations and dependency updates in a non-production environment first. Run `npm audit`, typecheck, lint, Vitest, build, and the configured Playwright suite before release.
- Re-run the RLS audit and pgTAP tests after policy changes. Never use production learners or credentials for test fixtures.
- Require HTTPS for public traffic, restrict admin accounts, and deactivate unused facilitator/test accounts.
- Run the documented manual accessibility review and measure Core Web Vitals with realistic deployed data; local build size is not a substitute for production performance monitoring.

## Required operator configuration summary

- Supabase project URL, anon key, and server-only service-role key.
- Independent `ANSWER_ENCRYPTION_KEY` and `ANSWER_DIGEST_KEY`.
- Public app URL and Supabase Auth redirect URLs.
- Optional Google OAuth client ID/secret configured in Supabase.
- Optional verified SMTP sender and SMTP credentials stored in n8n.
- Optional `AUTOMATION_WEBHOOK_SECRET`, plus `N8N_DB_PASSWORD` and `N8N_ENCRYPTION_KEY` for Compose.
