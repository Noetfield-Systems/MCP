# Judge.me × MCP Foundry — Read-only pilot QA checklist

Status: **production transport and OAuth configuration verified; real merchant consent and provider QA remain unverified**. Complimentary private pilot is the delivery objective. This is not a Judge.me approval, merchant connection receipt, or submission receipt.

## Version and boundaries

- Provider: Judge.me on Shopify; Merchant authorizes MCP Foundry using Judge.me OAuth.
- Permissions: read_products and read_reviews only; no write scopes.
- Transport: protected Foundry endpoint /mcp/judgeme; Foundry API key as Bearer authorization.
- Exactly two dedicated MCP tools:
  1. judgeme_get_product_rating_summary(product_handle)
  2. judgeme_list_published_review_evidence(product_handle,limit=5,rating?)
- No review creation, edits, moderation, archive, sync, emails, checkout or webhooks.
- Existing PostgreSQL, accounts and Foundry API keys are reused. No new service is required.
- The connector is deployed and runtime OAuth configuration is verified. A specific merchant must authorize it before provider tool calls can succeed. Do not recreate existing credentials.

## Provider clarification — 2026-11-30
- OAuth bearer token resolves the authorized shop; no legacy query credentials.
- Negative product ID lookup returns 404 under the confirmed provider behavior. Resolve handle via the authenticated products collection; verify the actual collection schema and pagination against a live merchant.
- Only literal boolean published=true is accepted. Filter published reviews by exact product_external_id; never include other product records from shop-wide fallback. Missing external identity is an explicit error.
- Unit fixtures are not a live OAuth or QA receipt.

## Setup for real partner QA

1. Create a Shopify Development Store, install Judge.me and create products with identifiable handles.
2. In the Judge.me developer app settings, register a callback URL:
   https://mcp-foundry-web-production.up.railway.app/api/integrations/judgeme/callback
3. Reuse the existing runtime JUDGEME_CLIENT_ID, JUDGEME_CLIENT_SECRET and FOUNDRY_OAUTH_ENCRYPTION_KEY. Their names and live configured=true are verified; do not rotate them or change PUBLIC_URL or provider callbacks as part of this QA.
4. Open /judgeme.html when signed in to Foundry. Connect and explicitly authorize read_products and read_reviews.
5. Create an owner API key using the existing Foundry account/key flow. Connect a compatible Streamable HTTP MCP client to https://mcp-foundry-web-production.up.railway.app/mcp/judgeme with Authorization: Bearer YOUR_FOUNDRY_KEY.
6. Capture a **redacted** run receipt: provider store identifier, test product handle, run timestamp, MCP host and host version, tool name, result checksum or scalar count; never persist bearer tokens or raw PII.

## Seed dataset and expected outcomes

Create at least these samples in a single development store:

- Product A: Published 5-star review and Published 1-star critical review. Expected count 2, mean 3.0, distribution {1:1,2:0,3:0,4:0,5:1}.
- Product A: a Pending review, a Hidden review and an Archived review that previously had curated=ok. None may appear in tool results.
- Product B: a Published 4-star review. It must NEVER appear under Product A.
- Product C: no reviews. Expected count 0 and average_rating=null, complete=true.
- One Published review with email / HTML markup in its body to exercise excerpt redaction.
- Optional: >1,000 published Product A reviews to check page limit and complete=false.

## Acceptance matrix (mark from evidence, never assumptions)

| Test | Expected result | Status |
|---|---|---|
| T01 OAuth | Read-only scopes and correct authorized merchant | UNVERIFIED |
| T02 Product | Handle resolves to Judge.me internal product ID | UNVERIFIED |
| T03 Rating | Full Published set matches expected mean and histogram | UNVERIFIED |
| T04 Pending/Hidden | Neither included | UNVERIFIED |
| T05 Archived | Archived excluded, even when curated=ok | UNVERIFIED |
| T06 Critical | Published 1-star evidence preserved | UNVERIFIED |
| T07 Product isolation | No Product B records under Product A or invalid ID fallback | UNVERIFIED |
| T08 Tenant isolation | Key from account A cannot fetch account B merchant's data | UNVERIFIED |
| T09 Errors | 401, 403, 404, 429 and provider errors fail closed | UNVERIFIED |
| T10 Privacy | No reviewer email, phone, IP, raw HTML or secret leaks | UNVERIFIED |
| T11 Real MCP host | Tools listed and both invoked from named client | PARTIAL — official Node SDK listed both and invoked both; unconnected calls denied; provider success pending |
| T12 Disconnect | Local credential removed; subsequent invocations denied | UNVERIFIED |
| T13 Deployment | /healthz and /mcp/judgeme work at a deployed commit SHA | PASS — live official SDK transport at 414ddff; not provider acceptance |
| T14 Regression | Existing MCP Builder, published revisions and payment routes unaffected | PARTIAL — existing builder, scoped access, browser and other main workflows passed; payment-specific live check not established |

Unit test fixtures validate known edge cases but do NOT count as real-provider acceptance evidence.

## Submission packet / external verification

- Test app/merchant access: NOT YET PROVIDED
- Exact deployment URL and commit: VERIFIED https://mcp-foundry-web-production.up.railway.app/judgeme.html at `9db731f88bf5585831f8d9e41958615522a8b209`.
- Installation guide: docs/JUDGEME-INSTALL.md
- Technical spec: source modules src/judgeme/core.mjs and src/judgeme/integration.mjs
- Redacted deployment/SDK boundary receipt: [production run](https://github.com/Noetfield-Systems/MCP/actions/runs/47240278786/job/144729779357), 2026-12-04 01:03:43 UTC. `configured=false`, `connected=false`, both tools discovered, both disconnected invocations denied, installation page and activation link passed. Real provider receipts remain pending.
- One-to-two-minute screencast with setup, two tool calls and negative-review inclusion: NOT YET RECORDED
- Judge.me-style merchant knowledge base article: use docs/JUDGEME-INSTALL.md as a first draft, then share the required Google Doc.
- Submit the official technical review form only after the above are complete:
  https://form.asana.com/?d=785777602510242&k=eQvB_7UMNDC90RA3EG6Llg
- Record the real submission receipt before setting status SUBMITTED; approval, directory listing and promotion are separate decisions.

Official references:
- https://judge.me/help/en/articles/8278390-build-integrations-with-judge-me
- https://judge.me/help/en/articles/8283047-setting-up-oauth
- https://judge.me/help/en/articles/8409180-using-judge-me-api
- https://judge.me/api/docs

## Complimentary delivery checkpoint — 2026-12-03 Vancouver

Existing Railway service recovered under `noetfield-platform / mcp-foundry-web`, deployment `9c3922fc-6c10-4ebe-9cef-3df4e78955b1` SUCCESS at the commit above. [Main workflow](https://github.com/Noetfield-Systems/MCP/actions/runs/47239135123) succeeded. Runtime inspection confirmed PUBLIC_URL present; JUDGEME_CLIENT_ID, JUDGEME_CLIENT_SECRET and FOUNDRY_OAUTH_ENCRYPTION_KEY absent. The existing Shopify QA sample/control products remain DRAFT; store is trial, not partner-development, and Judge.me is not installed. No new service, paid plan, or checkout required for Foundry's existing free account; it supports two servers and ten tools under existing limits. Connector evidence retrieval is capped at 20 pages per collection and 10 returned excerpts; this is not a per-account daily call quota. Use individual accounts, merchant consent and owner-issued keys; no precreated/shared credentials. Offer complimentary access without payment or card, and complete actual merchant QA before sending a final delivery claim. Do not treat this as official approval.


## Current acceptance delta — 2026-12-03 Vancouver / 2026-12-04 UTC

- Existing Railway production deployment `152fbd4f-4540-47ce-a149-4b93b1fed1a3` SUCCESS at `414ddff22a09673b20bd8fdbbacf54e4d260a3d3`; Railway lists `mcp.noetfield.com` and the legacy hostname on the same service. Branded hostname public browser verification is separate.
- Railway variable-name readback confirms all three Judge.me secrets present, plus PUBLIC_URL. No secret values exported or changed.
- [Actual production SDK receipt](https://github.com/Noetfield-Systems/MCP/actions/runs/47271475200/job/144834848499) at the same commit reports `LIVE_FOUNDRY_BOUNDARY_NOT_PROVIDER_QA`, PASS, configured=true, connected=false for the disposable acceptance account, both tool schemas, unauthorized and unconnected call denial, activation link. This supersedes historical configured=false; it does not prove any real merchant connection or disprove the Founder's reported separate consent session.
- Continue from the intended authorized merchant account, not an unrelated trial store. Obtain two successful provider-backed calls from a named external client, execute remaining T01–T14 scenarios, use existing KB draft, capture real 1–2 minute demo and submit the official review. No fresh infrastructure, account credential rotation, duplicate partner proposal or change to complimentary scope. Approval/co-marketing are later external outcomes. Existing commercial offers can proceed independently.
