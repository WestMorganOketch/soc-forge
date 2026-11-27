# SOC Forge n8n automations

These workflows use the durable database outbox. They never query learner records or receive canonical answers.

## Import

1. Copy `.env.example` to `.env`, generate independent random values for `AUTOMATION_WEBHOOK_SECRET`, `N8N_DB_PASSWORD`, and `N8N_ENCRYPTION_KEY`, and set the app URL reachable from the n8n container.
2. Start the app (`npm run dev`) and run `docker compose up -d`.
3. Open `http://localhost:5678`, create the local n8n owner, and import the three JSON workflows from this directory.
4. Create an SMTP credential named **SOC Forge SMTP**, test it, and select it for the `Send notification email` node.
5. Activate the three workflows. The dispatcher polls every minute; assignment reminders enqueue hourly for deadlines in the next 24 hours; cohort digests enqueue Monday at 09:00 UTC.

The Code nodes create HMAC-SHA256 signatures over `timestamp.nonce.raw-json-body`. Timestamps expire after five minutes, each nonce is one-use, and the application enforces a global limit of 60 signed calls per minute. Configure the same `AUTOMATION_WEBHOOK_SECRET` in the Next.js app and the n8n container. Keep n8n editor access limited to trusted operators because the signing secret is available to workflow Code nodes.

Email is at-least-once: the application leases outbox events, retries failures up to five times, and reclaims abandoned leases after 15 minutes. A mail server accepting a message immediately before n8n stops can cause a duplicate on retry. Review failed executions and the `automation_outbox` status before manual replay.

The Compose stack binds its editor to loopback and stores n8n plus its PostgreSQL database in named volumes. Do not expose port 5678 to the public internet without TLS, access controls, and a reviewed deployment configuration.
