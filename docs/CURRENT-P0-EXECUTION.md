# Current P0 — First paid Integration Engineering delivery

**Authority:** This is the only active commercial P0 for MCP Foundry. Read this before acting on the long-range roadmap or architecture appendices.

**Execution window:** 9 December 2026 – 8 January 2027 (30 days).

## Outcome

Close and deliver **one independently paid, customer-accepted integration**. Foundry is selling a bounded engineering outcome, not a new coding platform or model subscription.

## Offer and scope

The immediate self-serve entry offer is the existing **CA$199 Public API Quickstart**: one supported public HTTPS API, up to three read-only GET tools, one genuine upstream execution, and basic MCP client setup guidance.

It excludes OAuth, private upstream credentials, write operations and enterprise SLAs. Confirm that the customer controls or is authorized to use the source API and that the source fits the published scope before work starts. If it does not fit, do not silently expand the fixed offer: agree a separate written scope or arrange the published alternative/refund process.

Larger migration, repair or private integration work remains individually scoped. Do not present experimental starting prices as fixed checkout prices. Do not create a new checkout or sell model capacity in this P0.

## One commercial workflow

1. Start with existing inbound enquiries, warm introductions and documented lawful business outreach. A researched prospect is not consent to contact; record the applicable contact basis and do not send bulk or fabricated outreach.
2. Qualify the actual buyer and decision authority, recurring business task, source ownership/permission, API accessibility, named target client, deadline and budget.
3. Agree the exact deliverables and exclusions in writing. Send the live CA$199 checkout only when the request fits the Quickstart exactly.
4. Count payment only after the signed live Stripe webhook records the exact Payment Link, amount, currency, Checkout Session and PaymentIntent in the existing order ledger. A page visit, open Checkout Session, enquiry or quote is not revenue.
5. Execute with existing Foundry MCP/Doctor/Verification capabilities and VeridCode where useful. Test the real upstream source and one named client; retain reproducible evidence.
6. Record delivery evidence and the customer's explicit acceptance in Operator Desk. Fulfillment is not inferred from a payment, successful test or silence.
7. Measure actual labor, hosting, upstream and inference costs per accepted delivery. If any cost or processor reconciliation is unavailable, report margin as unknown.

## 30-day targets — targets, not results

- 50 relevant, individually researched outreach attempts or qualified inbound follow-ups.
- 5 qualified buyer conversations.
- 3 written, customer-specific proposals.
- At least 1 independent paid order **and** accepted delivery.

Track outreach sent, replies, qualified conversations, proposals, paid orders, accepted deliveries, cycle time and cost per verified outcome. Do not invent counts or customer references.

## Technical scope of this P0

- Map the exact existing Quickstart Payment Link to an idempotent `pilot_orders` record through the existing signed Stripe webhook; preserve refund handling.
- Persist request-contact consent separately from optional marketing consent. A paid checkout contact without enquiry consent is fulfillment-only, not a marketing lead.
- Show the consent state and paid-order evidence in the existing Operator Desk.
- Put a direct path to the existing CA$199 offer on the current homepage.
- Expose the existing Doctor and Verification Lab through three owner-scoped MCP tools: get_mcp_doctor_report (builder:read), run_mcp_verification_checks (builder:write), and accept_mcp_contract_baseline (builder:write). Use the same remote MCP endpoint for Claude Code, Codex CLI and OpenCode; no per-client adapter or new execution engine.
- Record the caller-reported client label on each verification receipt. It is self-reported, not host fingerprinting; keep the evidence tier at CONFIG_GENERATED until a real named host discovers and invokes the tool.
- Test valid, mismatched, unpaid, test-mode, duplicate and refund events. Reuse the existing database, webhook, order ledger, operator workflow and deployment.

## Explicitly not active

No Coding Plan, model-capacity resale, new Model Gateway, Agent Gateway/ACP adapter program, Marketplace expansion, Foundry Apps expansion, universal cross-agent context, Agent Workforce, new CRM, duplicate scheduler, duplicate runtime or parallel billing system. Keep the Universal AI & Coding Infrastructure vision as a strategic appendix; release a capability only after a written commercial trigger based on observed customer demand and positive unit economics.

## Verified baseline and limits

At the 9 December 2026 live-account read, the CA$199 Payment Link was active, but all eight observed Checkout Sessions were unpaid or expired; no independent Quickstart purchase was verified. The production Stripe webhook endpoint is enabled for checkout completion, asynchronous payment and refund events. Railway exposes a `STRIPE_WEBHOOK_SECRET` variable name, but its value cannot be inspected in this connected session; verify a real signed event before claiming production webhook acceptance. `STRIPE_SECRET_KEY` is absent from the service's visible variable names, so in-app processor-fee/net/bank-settlement reconciliation is not enabled. Do not claim bank-settled revenue or gross margin without that readback. The Payment Link has automatic tax disabled; do not claim automatic tax calculation or collection.

**Definition of done:** one independent buyer, one exact live payment, one real integration delivered, one explicit customer acceptance, and an evidence-backed cost-per-verified-outcome record. Anything less is progress, not completion.

## Deployment boundary — 9 December 2026

- The merged release is live on the existing mcp-foundry-web service. The production /api/status endpoint returns git_sha 043aa421e4d1fb3434b324b9d308ba0a59f2fead; /healthz and the public homepage return HTTP 200. The CA$199 Quickstart CTA and scope copy are visible.
- The merge triggered the existing Railway GitHub auto-deploy; no new Railway service was created. mcp.noetfield.com still resolves directly to the Railway origin. The canonical Cloudflare runtime acceptance has not passed, and the X-Foundry-Runtime: cloudflare marker has not been observed. Do not describe the production domain as cut over to Cloudflare.
- Railway watch patterns are now limited to runtime source/public assets, package manifests and the Neon startup migration script. Documentation, test and acceptance-script-only commits are skipped; the existing service remains running.
- MCP Foundry CI passes on the current main head. P0-P2 multi-tenant and Real Business/Web3 acceptance passed. Production MCP external acceptance is still exercising the authenticated MCP bridge; do not claim named-host verification until the actual client test and receipt readback pass.
- No independent paid Quickstart purchase or accepted customer delivery has been verified. The live Payment Link is available, but payment and delivery remain commercial outcomes, not code-deployment outcomes.


## Current delivery-control amendment
The 9 December 2026 execution-order, independent acceptance, WIP, v1.1 and Cloudflare CF349 sequencing rules are governed by [FOUNDER-DELIVERY-CONTROL-AMENDMENT-2026-12-09.md](FOUNDER-DELIVERY-CONTROL-AMENDMENT-2026-12-09.md). This does not change the single commercial P0 or its offer/definition of done.
