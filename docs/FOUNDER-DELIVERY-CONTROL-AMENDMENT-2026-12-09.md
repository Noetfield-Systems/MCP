# Foundry Delivery-Control Amendment — 9 December 2026

**Authority:** This amendment resolves execution-order and evidence ambiguities in the Foundry master implementation ledger. It does not replace the canonical commercial P0. Where an older roadmap or report conflicts with this amendment, apply the priority and acceptance rules below. The existing product, customer, identity, credential, billing, database, and venture boundaries remain intact.

## 1. Controlling execution order

1. **P0 — First paid Integration Engineering delivery.** The sole active commercial P0 remains [issue #4](https://github.com/Noetfield-Systems/MCP/issues/4), governed by [CURRENT-P0-EXECUTION.md](CURRENT-P0-EXECUTION.md). Deliver one independent CA$199 Public API Quickstart that is genuinely paid, executed against one authorized public HTTPS API, handed off through a named MCP client, and explicitly accepted by the customer. The execution window remains 9 December 2026–8 January 2027. Do not condition this sale on Model API, VeridCode Engine, PLUGIN, subscription billing, or Cloudflare cutover work.

2. **P1 — Finish bounded release and runtime acceptance.** Complete the VeridCode Engine and PLUGIN external-host prerequisites, then reconcile the single canonical Foundry Developer API candidate (#266), deploy it through the existing release path, and test it with real provider/client operations. Keep this separate from the Quickstart sales lane.

3. **P1 — Existing CF349 Cloudflare runtime cutover (runbook only for now).** Keep the target architecture and the existing [Founder OS issue #838](https://github.com/Noetfield-Systems/sina_founder_os/issues/838) / CF349 workstream. Until (a) #266 is merged/deployed and its real provider call plus persisted usage readback are accepted, and (b) the VeridCode Engine is healthy with its live acceptance complete, do **not** execute the Cloudflare runtime deployment, bind production credentials, change DNS, or cut over ingress. Only maintain the runbook and existing design evidence. Keep the commercial Quickstart lane protected. After both entry conditions are green, continue the same CF349 workstream; do not open a duplicate migration program or create a second production database. Railway remains canonical in the meantime.

4. **P2 / demand-led — Remaining distribution and subscription expansion.** Preserve the existing release artifacts and Stripe product/price identity. Do not invent a version synchronization, new product, new Price, or paid capability before the corresponding host/customer demand and acceptance are proven.

## 2. Foundry PR reconciliation and WIP policy

- **PR #265 is closed** (9 December 2026, 07:19:58 UTC) and explicitly marked superseded by #266. Do not reopen or merge it.
- **PR #266 is the one canonical Developer API / account-scoped gateway candidate.** It was moved to **Draft** on 9 December 2026. Current recorded head: `fc419bbc5f249769dd36f748df0bace91b120d3b`; recorded PR base: `043aa421e4d1fb3434b324b9d308ba0a59f2fead`; current main at inspection: `51ccb9a57cb476c8d44fabb6e18114d485245b26`.
- The PR CI run `48247755672` passed `npm run check`, `npm test`, and the repeatable PostgreSQL migration test; the design/accessibility run also passed. This is code/CI evidence only. The PR comment records `mergeable_state=dirty` because the base is stale. No production `POST /v1/chat/completions`, persisted `/v1/usage` readback, or completed named-client model handoff was independently observed.
- Reconcile #266 against current main, resolve conflicts, preserve its BYOK and least-privilege boundaries, rerun required CI, then request review. Do not merge based only on old-head CI. Keep it Draft until the independent VeridCode Engine and PLUGIN external-host prerequisites in section 4 are green. After deployment, perform the real provider and usage acceptance in section 5 before calling Developer API v1.1 released.
- **WIP cap: at most three active PRs across the Foundry repository.** “Active” means currently being edited, reviewed, or expected to merge in the current execution window. Old open PRs are backlog, not automatically active. Park them as Draft/backlog with a named next trigger; do not blindly close valid historical work. Do not start a fourth active PR until one active slot is merged, closed, or explicitly parked.

This separates merge readiness from production capability acceptance. #266 is the candidate being accepted; its own production acceptance cannot be treated as a prerequisite to its own merge. The external Engine and PLUGIN prerequisites are pre-merge entry conditions; real provider invocation, usage readback, named-client handoff, and exact deployed-SHA checks are post-deploy release conditions.

## 3. Workstreams previously described as three “blockers”

These are independent workstreams, not three universal blockers to the current CA$199 Quickstart.

| Workstream | Verified state | Owner role / target date | Action and boundary |
|---|---|---|---|
| Passkey/WebAuthn | Production Chromium virtual-authenticator acceptance already passed in workflow `47257549808` on 4 December 2026: enrollment, logout, same-account passkey login and continuation. A physical browser/password-manager prompt was not proven. The latest docs-only main revision did not trigger a new production browser run. | Foundry Auth & Browser QA / 10 Dec 2026 | Re-run the existing production browser workflow against the next relevant code release or after auth/origin changes. Do not present this as an uncompleted first pass or block the Quickstart on a physical-device prompt. |
| Stripe Pro / recurring subscriptions | Separate from the current one-time CA$199 Quickstart. The repository deployment guide refers to seven existing recurring Price IDs for the separate Lead/Sales Agent subscription products; it separately instructs preserving the existing Foundry Pro credentials and customer identity. Do not treat those seven IDs as Foundry Pro prices or substitute one for another. Current P0 does not sell model capacity or launch a new subscription plan. The present connected account's live Pro/Agent subscription lifecycles were not independently reconciled in this review. | Foundry Commerce & Billing / 11 Dec 2026 | Verify the seven existing Lead/Sales Agent Price IDs separately from Foundry Pro, including mode, webhook and entitlement mapping, using the authorized account and test-mode lifecycle. Preserve existing Prices and Foundry Pro identity; do not substitute one Price for another, create replacement products/prices, or make a live charge as part of this task. This is not a prerequisite for CA$199 Quickstart acceptance. |
| “Sync with 0.2.5” | There is no version-sync requirement. Official MCP Registry is v0.2.0; OpenAI distribution package is v0.2.5. The release-channel document explicitly says these are distinct artifacts and must not be forced to the same number. Original four-file v0.2.5 package reconciliation is recorded complete. The connected ChatGPT catalog currently proves account/listing operations, but does not expose the required owned-tool test/invoke calls; inspected private tools were not upstream-tested and usage remained zero. | Foundry Distribution & Host QA / 10 Dec 2026 | Preserve both versions and all four original package files. Verify exact package bytes and clarify which host operations are supported. Do not change the version, regenerate assets, or resubmit the package merely to “sync” it. Any new host capability requires its own justified package release and actual host acceptance. |

Owner names above are **role ownership and target dates**, not claims that a named GitHub user has already been assigned.

## 4. P1 entry conditions: independent Engine and PLUGIN proofs

| Gate | Current evidence | Owner role / target date | Required receipt |
|---|---|---|---|
| VeridCode Agentic Engine | PR #20 remains open. Recorded live acceptance saw `GET /health` return HTTP 404; ten human scenarios were blocked (0/10). Provider probe success did not reach workspace admission. The Engine deployment, VeridCode-owned PostgreSQL connection, E2B key and matching gateway token were not present in the inspected staging inventory. | VeridCode Runtime Commissioning / 11 Dec 2026 | Commission the existing `services/agentic-engine` service and required private configuration; prove `/health` readiness, workspace admission, ten live scenarios, and a real general-agent tool operation. Preserve independent VeridCode credentials, database and deployment boundary. |
| PLUGIN external-host interop | PR #5 remains open. GitHub Actions OIDC is not a Founder user grant. Actual user credential issuance and native ChatGPT/desktop host invocation remain unproven. | PLUGIN Host Interop / 11 Dec 2026 | Complete a real per-user authorization from a supported external host, discover the advertised scoped tools, invoke one real authorized operation, verify durable readback, and revoke access. A manifest, CI pass or generated installation config is not host acceptance. |

Both gates must be green before #266 leaves Draft for merge review. Neither gate blocks the existing Quickstart offer.

## 5. Developer API v1.1 release acceptance

After #266 has been rebased/current with main, required CI passed, reviewed, merged, and deployed, do not label v1.1 operational until all of the following receipts exist:

- A real authorized account uses a provider credential already connected to that account; `POST /v1/chat/completions` succeeds against a real provider using the explicit `model:invoke` scope.
- The provider-qualified model, response, and request metadata are captured without exposing credentials. SSE streaming, timeout, client cancellation/disconnect, bounded response size, and error/fallback behavior are exercised on the real runtime.
- `GET /v1/usage` reads back the persisted request/token usage receipt for the same account and call. Provider cost remains **unknown** if the provider does not report it; never infer or fabricate cost.
- The named client actually authenticates, invokes the model route, and performs an authorized scoped MCP operation where intended. Read-only external MCP responses are not independent outcome verification.
- Tenant isolation, revoked/expired credentials, missing scope, rate limits, idempotency, and cross-account denial are proven against the deployed SHA.
- The exact deployed SHA is read back from production. A successful CI workflow, HTTP health response, or source merge alone is not release acceptance.

These are the completion conditions for the v1.1 candidate, not conditions that can be circularly required before #266 itself is merged.

## 6. Cloudflare-first runtime cutover — P1 runbook, no duplicate migration

The canonical Foundry PostgreSQL authority has **already moved to the existing Neon database**. The prior CF349 record documents the Neon authority marker, post-switch application readbacks, independent recovery/restore evidence, and retirement of the old Railway PostgreSQL compute/storage. Do not repeat the data import, recreate the old database, or create a second source of truth. Continue the existing CF349 issue #838 and existing Cloudflare runtime branch/target.

Target ownership:
- **Cloudflare:** primary application/edge runtime and public ingress; use the already-qualified Worker/Container architecture. R2 remains the object/archive store where already used.
- **Neon:** canonical Foundry application PostgreSQL, shared by the one canonical data model.
- **Supabase Auth:** target identity service only through a deliberate compatibility migration that preserves existing account IDs, grants, credentials, passkeys, recovery and active sessions. Do not introduce a parallel identity store or dual-write. Until that migration is qualified, preserve the existing production identity behavior.
- **Railway:** temporary serving fallback during cutover only. Retain it permanently only if a measured cost/technical comparison shows a real advantage. Do not provision additional Railway infrastructure.

### Runtime cutover acceptance gates

1. **Private target and exact release:** bind the existing Cloudflare target using the protected owner-controlled configuration; exact Git SHA, runtime readiness, private probe, secrets/credentials availability and Neon connectivity pass. Do not request or print secret values in chat.
2. **MCP protocol parity:** from official MCP SDK clients, run `initialize`, `tools/list`, and at least one real `tools/call` against the Cloudflare origin. Compare tool inventory, auth scopes, outputs, errors and usage receipts with current production. A browser GET returning 405/404 on a protocol endpoint is not, by itself, an MCP outage test.
3. **Identity and OAuth continuity:** complete real sign-in and authenticated MCP flows; verify OAuth issuer/resource metadata, PKCE/state, callbacks, cookies, refresh/revocation, passkey RP/origin, tenant isolation, and return-to-client behavior. Preserve existing grants and customer identities.
4. **Billing continuity:** verify the existing CA$199 Payment Link/checkout path and signed webhook event handling on the new origin, including idempotency, paid/unpaid distinction, refund and order readback. Use isolated test-mode events for acceptance unless a real live payment is separately authorized. Do not change existing Prices or infer revenue.
5. **Neon continuity and recovery:** use the existing Neon database and existing R2 recovery archive. Verify current migrations, row/reference/sequence parity, transaction behavior, webhook/order history, credentials and account relationships. No database re-import, duplicate writer, cross-tenant cache, or dual-write.
6. **Zero-downtime cutover and rollback:** keep Railway serving the canonical hostname until all prior gates pass; lower DNS TTL and prepare a reversible route rollback. Switch ingress once, confirm the Cloudflare runtime marker and exact SHA, repeat public/authenticated probes, and retain Railway as rollback only for the agreed observation window. Retire old compute only after traffic, recovery and cost evidence support it.
7. **Streaming and workload economics:** measure real Streamable HTTP/SSE duration, connection behavior, client disconnect/cancellation, backpressure, payload bounds, cold-start/latency and per-verified-call cost on Workers/Containers. Select Worker vs Container placement from observed behavior and total cost—not a blanket assumption that every streaming workload is cheaper on Workers.

Current state: Cloudflare runtime marker absent on the latest inspected production acceptance; Railway remains canonical runtime. The target DB is already Neon. This is a runbook-only P1 until #266 production provider/usage acceptance and VeridCode Engine live readiness both pass. No production binding, DNS cutover, or Cloudflare production deployment is claimed by this amendment.

## 7. Reporting contract

Every delivery status must distinguish: source change, required CI, production deployment, exact-SHA readback, real provider/client operation, independent outcome verification, customer acceptance, collected payment, processor/bank settlement, and measured cost. Mark absent evidence **NOT VERIFIED**; do not collapse these categories into a green “E2E” label. Record the exact receipt/run/commit and next action. Keep the Quickstart revenue lane moving while separate P1 work proceeds within the three-active-PR limit.
