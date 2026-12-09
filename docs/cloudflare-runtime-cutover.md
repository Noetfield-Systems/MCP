# Foundry Cloudflare cutover (CF349)

The canonical database is already Neon. Do not export it again or recreate Railway PostgreSQL. Exact runtime candidate 2d21d35e258c23e636ff3adc768c3a92842d5f66 passed the real Cloudflare qualification including scheduled execution across container destruction and session persistence (Founder OS run 47602516918).

## Owner-controlled binding handoff

In Cloudflare Workers & Pages, open **mcp-foundry** > Settings > Variables and Secrets. Use the existing authorized source values from your own secret store/dashboard. Never paste values into chat, issues, Git, or CI output. Use the existing production Neon DSN (not the qualification database). Preserve existing encryption keys exactly; rotating them during cutover breaks stored provider credentials.

- Required: DATABASE_URL, FOUNDRY_OAUTH_ENCRYPTION_KEY, FOUNDRY_UPSTREAM_ENCRYPTION_KEY, FOUNDRY_ADMIN_TOKEN.
- Preserve configured integration variables: FOUNDRY_AUTH_FROM, FOUNDRY_FABRIC_INFERENCE_TOKEN, FOUNDRY_GITHUB_CLIENT_ID, FOUNDRY_GITHUB_CLIENT_SECRET, FOUNDRY_GOOGLE_AGENT_CLIENT_ID, FOUNDRY_GOOGLE_AGENT_CLIENT_SECRET, FOUNDRY_GOOGLE_AUTH_ORIGIN, FOUNDRY_GOOGLE_CLIENT_ID, FOUNDRY_GOOGLE_CLIENT_SECRET, FOUNDRY_MANAGED_OPENROUTER_KEY, FOUNDRY_RESEND_API_KEY, HEAD_AGENT_BRIDGE_KEY, HEAD_AGENT_OWNER_ID, HEAD_AGENT_OWNER_LOOKUP_EMAIL, HEAD_AGENT_OWNER_LOOKUP_GOOGLE_SUBJECT, JUDGEME_CLIENT_ID, JUDGEME_CLIENT_SECRET, STRIPE_WEBHOOK_SECRET. If configured, retain STRIPE_SECRET_KEY and STRIPE_PRICE_ID as well.
- New runtime-only values: FOUNDRY_EDGE_INTERNAL_KEY (a newly generated strong secret, at least 40 characters), FOUNDRY_RELEASE_SHA (2d21d35e258c23e636ff3adc768c3a92842d5f66), and a temporary high-entropy FOUNDRY_EDGE_PROBE_KEY for controlled pre-cutover checks.
- Leave FOUNDRY_EDGE_ACTIVE absent until production activation. Do not set it to the string "0" (the qualified adapter tests presence).
- Do not migrate one-shot bootstraps, Railway service metadata or the retired database cutover flags. The runtime fixes PUBLIC_URL to the canonical domain and starts from the existing Neon database.

The official Wrangler secret bulk command accepts a locally controlled JSON or .env file; never commit or attach that file. Use the production Worker configuration and your own authenticated Cloudflare session. The owner may also use the native dashboard directly. Provider values are not included in this document.

## Acceptance and closure

Keep the Railway origin serving until the exact Cloudflare production candidate authenticates against the existing data and passes public MCP, existing session/login, native workflows and configured integrations. Check registered OAuth callback origins and payment webhook configuration. Then attach the existing canonical hostname to the Cloudflare Worker, verify DNS/TLS and exact runtime identity, run the existing browser and integration acceptance against that hostname, disable preview ingress, and retire only the old Foundry application service and its already-retired PostgreSQL service. Preserve Neon and the verified private R2 archive. No new plan or duplicate engine is needed.

Never mark the migration complete before the canonical readback and Railway service retirement are observed.

## Reconciled candidate

The current candidate retains the original qualified adapter while incorporating current main. Re-run live qualification for the exact new source revision; the previous 19/19 result is historical, not qualification of this revision. Keep workers.dev and preview URLs disabled by default. Preserve configured OpenAI domain verification and redirect configuration, managed-inference providers and agent billing price identifiers: OPENAI_APPS_CHALLENGE, FOUNDRY_OPENAI_PLUGIN_REDIRECT_URI, FOUNDRY_MANAGED_DEEPSEEK_KEY, FOUNDRY_MANAGED_CF_TOKEN, FOUNDRY_MANAGED_CF_ACCOUNT_ID, STRIPE_LEAD_STARTER_PRICE_ID, STRIPE_LEAD_PROFESSIONAL_PRICE_ID, STRIPE_LEAD_BUSINESS_PRICE_ID, STRIPE_SALES_STARTER_PRICE_ID, STRIPE_SALES_PROFESSIONAL_PRICE_ID, STRIPE_SALES_BUSINESS_PRICE_ID, STRIPE_COMBINED_PROFESSIONAL_PRICE_ID. Set FOUNDRY_RELEASE_SHA to the exact deployed revision. Do not copy one-shot commission flags or secrets into Git or logs. Before retiring Railway, seed the durable recovery alarm using the existing authenticated private kick mechanism and verify pending schedules survive a container restart.


## Acceptance split

The normal `live-acceptance.yml` workflow now verifies that the canonical host serves the exact deployed commit and records whether the current origin is the Railway origin or Cloudflare. It does not mislabel the current Railway deployment as a Cloudflare cutover.

After the owner-managed Cloudflare bindings and route are activated, run **Actions → Cloudflare production cutover verification → Run workflow**. That dedicated workflow requires both the exact current release SHA and the `x-foundry-runtime: cloudflare` response header. It is a verification workflow only; it does not create or configure Cloudflare resources and does not accept secrets pasted into chat.
