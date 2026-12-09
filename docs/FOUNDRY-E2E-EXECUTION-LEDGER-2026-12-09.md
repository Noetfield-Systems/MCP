# Foundry E2E Execution Ledger
**Snapshot:** 2026-12-09 UTC  
**Purpose:** Evidence-based state of Foundry and its dependent systems. This snapshot is not a blanket production-readiness or full-E2E certification.

## Executive status

**Foundry production service is online and serving authenticated routes. The full Foundry ecosystem is not yet E2E-complete.** One HDIR provider-failover correction was merged in this session. Foundry's BYOK Developer API is in an open PR. VeridCode's actual agent-engine acceptance currently fails because the separate engine hostname returns 404 and the engine README states that its initial production deployment has not been established. PLUGIN native-client acceptance and Execution Engine live commissioning remain incomplete.

The existing CA$199 Public API Quickstart remains the active commercial priority. No new customer payment or revenue was created or verified in this execution session.

## 1. Observed evidence

### Foundry / MCP production
- Existing Railway project: `noetfield-platform`; environment: `production`; service: `mcp-foundry-web`.
- Service source: `Noetfield-Systems/MCP`, branch `main`; custom domain: `mcp.noetfield.com`.
- Latest observed live deployment: `1b3df5a1-d83e-4a7e-8a33-e6a6e1762925`, status `SUCCESS`, commit `a5b364d122b4fc04c16bfa6a328c7e5d961a0998`.
- Railway environment health: 1 running replica, 0 crashed, 0 warnings, 0 critical issues, 0 recent failures, no pending work.
- Observed production HTTP logs: repeated `GET /api/status` = 200; `POST /mcp/foundry` = 200 and 202; `POST /mcp/authorized` = 200 twice from an authenticated MCP client.
- These observations prove the existing production endpoint is online and handling requests. They do not prove every OAuth flow, every new Developer API route or every external host integration.
- Runtime logs also contain failed OAuth test events with `invalid_scope`, `resource_mismatch` and `exchange_rejected`, plus Google social-login `OAUTH_CODE_REJECTED`. Do not weaken audience/scope validation to make acceptance pass.
- The canonical P0 document reports the Cloudflare runtime marker `X-Foundry-Runtime: cloudflare` was not independently observed. Therefore Cloudflare cutover remains **NOT VERIFIED**.

### Foundry Developer API / agent access
- PR #266: `Build Foundry Developer API and account-scoped agent gateway`; branch `feat/foundry-developer-platform-e2e-v2`; head `fc419bbc5f249769dd36f748df0bace91b120d3b`.
- Scope includes BYOK `/v1/models`, `/v1/chat/completions`, `/v1/usage`, `model:invoke`, SSE/tool-call handling, account-owned context, explicitly selected read-only external MCP gateway, docs and tests.
- Observed CI for run `48247755672`: test job **SUCCESS**, including `npm run check`, `npm test` and repeatable PostgreSQL migration test.
- PR #266 reports GitHub `mergeable_state=dirty` against an older `main` base SHA `043aa421e4d1fb3434b324b9d308ba0a59f2fead`; it is not ready to merge. It must be rebased/reconciled with current main and acceptance rerun.
- PR #265 is an older overlapping predecessor. Do not merge both; keep one canonical implementation after full diff reconciliation.
- No production Developer API provider invocation or account-scoped usage readback was observed in this snapshot. Status: **PARTIAL / OPEN PR**.

### HDIR
- PR #20 `Fix HDIR provider HTTP normalization and authorized billing-failure fallback` was merged to `main` during this session.
- Merge commit: `c0583f5866fbab0090b4307f80d79901dfd16bc2`.
- Change recognizes both router and direct DeepSeek HTTP error shapes, permits eligible HTTP 402 fallback and extends billing-failure cooldown. Regression tests cover DeepSeek-to-Z.ai fallback with unknown actual cost remaining null, and generic configured-route fallback.
- Pre-merge CI was green. No live provider charge/fallback was executed in this session. Status: **CODE MERGED / LIVE PROVIDER ACCEPTANCE NOT RUN**.

### PLUGIN
- Repository README states PLUGIN is a foundation candidate, not a deployed standalone product.
- PR #5 `ChatGPT native Founder Operator — scoped UHAIL 2.0 desktop MCP adapter` is open; its observed workflows passed, but actual credential issuance and an authenticated native ChatGPT invocation remain pending.
- `tests/ACCEPTANCE.md` marks the 30 runtime/client journeys NOT RUN, including OAuth, Cursor, Claude, ChatGPT, Codex, project continuity, tenant isolation, recovery, billing and commercial outcome.
- Status: **SPEC / FACTORY SOURCE + OPEN PR; CLIENT ACCEPTANCE NOT RUN**.

### VeridCode
- PR #20 `P0: General-purpose agent tool-calling and Quick Build separation` is open.
- Passing observed checks include source verification, agentic transport/database E2E, public studio and managed inference health.
- Failing observed checks include strict ten-scenario production acceptance and live general-agent compatibility.
- The strict human scenario receipt reported engine health HTTP 404, ready=false, passed=0, blocked=10.
- The general-agent receipt showed the managed model provider probe passed (Cloudflare GLM, native function protocol), but production engine health returned HTTP 404; no workspace or agent run was created.
- `services/agentic-engine/README.md` explicitly states initial production deployment is not established and the known public hostname returns 404. It requires a separate Node 22.19+ Railway service rooted at `services/agentic-engine`, a VeridCode-owned PostgreSQL database, `E2B_API_KEY`, and the matching `VERIDCODE_GATEWAY_TOKEN`.
- Railway staging includes the managed inference service with Cloudflare credentials and gateway-token variable names, but the currently visible service has no E2B key variable. The production engine host is not present in the inspected Railway projects/services.
- Do not rewrite the acceptance test to treat 404 as success. The external provisioning dependency is: a correctly scoped E2B credential and the separately deployed Engine service with its VeridCode-owned DB and matching gateway authorization.
- Status: **ENGINE NOT DEPLOYED / LIVE AGENT ACCEPTANCE BLOCKED**.

### Execution Engine
- PR #10 `P0: Actual reference-to-product live acceptance driver` is open and not mergeable at the inspected snapshot.
- Existing `COMMISSIONING.md` contains prior independent receipts:
  - one real VeridCode template workflow through model inference, D1 durable admission, Linux sandbox, publisher and byte-for-byte public readback (Dec 2);
  - a separate 8/8 concurrent template-delivery test (Dec 2).
- Those receipts are valid for the specific template/full-stack use cases described. They do not prove arbitrary AI-generated backends, generic coding-agent parity, VeridCode production agent-engine deployment, Foundry/Company OS integration or paid external customer delivery.
- `INTEGRATION.md` and `COMMISSIONING.md` still list native Runway/MOTOR adapters, durable recovery, actual cost reconciliation, general coding-agent PR generation and broader application parity as outstanding.
- Status: **BOUNDED REFERENCE JOURNEYS VERIFIED HISTORICALLY / CURRENT GENERAL ACCEPTANCE OPEN**.

### Commerce
- The canonical P0 execution document identifies a live CA$199 checkout path but reports observed sessions were unpaid/expired and no independent purchase was verified.
- A webhook endpoint is enabled, but the current service variable-name inventory does not establish a valid Stripe production secret or successful signed payment acceptance. Secret values were not inspected.
- Status: **OFFER/CTA EXISTS / SETTLED CUSTOMER PAYMENT NOT VERIFIED**.

## 2. Work completed in this session
1. Inspected current repository ownership and relevant open PRs across MCP, HDIR, PLUGIN, VERIDCODE and EXECUTION-ENGINE.
2. Reviewed the HDIR #20 code diff and successful test evidence; merged it to main (merge commit above).
3. Verified the Foundry Railway production service is online and read actual HTTP logs for status, public MCP and authenticated MCP calls.
4. Retrieved failing VeridCode workflow logs and traced the 404 acceptance failure to an Engine service that has not been deployed, consistent with its own deployment README.
5. Attempted to start a one-time Railway Cloud Agent to continue the multi-repository build. Railway rejected the run before the agent started: `Agent usage limit reached`. No background agent was launched.
6. No production secrets were read or changed, no provider spend was incurred, no customer payment or outreach was attempted, and no production database mutation was made.

## 3. Remaining acceptance work

| Workstream | Next concrete action | Release criterion |
|---|---|---|
| Foundry #266 | Rebase/reconcile against current `main`; retain a single canonical PR; rerun tests and auth/security acceptance | Conflict-free merge, then exact live SHA, model API call and scoped usage readback |
| Foundry OAuth | Diagnose `invalid_scope` / `resource_mismatch` and social-login rejection without weakening validation | Clean authorization-code + PKCE flow, correct audience/scopes, negative tests |
| Cloudflare | Run owner-managed cutover check after correct release | Exact runtime marker and origin independently observed |
| HDIR | Execute a budget-bounded live fallback test only with already authorized provider credentials | Real provider route receipt, correct usage/cost provenance and no unauthorized fallback |
| PLUGIN #5 | Complete credential issuance and native client invocation; run the acceptance matrix against the supported host | Real initialize/list/call, tenant denial, revoke and project continuity receipts |
| VeridCode Engine | Obtain authorized E2B key, deploy the separate Engine to the VeridCode-owned Railway environment/DB, then run real workspace and multi-file tasks | `/health` ready=true, real model/tool/sandbox/test/artifact receipt, interruption recovery and 10-scenario acceptance |
| Execution Engine #10 | Unblock current acceptance and run pinned reference-to-product journey | Real current commit, independent evaluator, durable receipt, actual cost or explicit unknown |
| Commerce | Fulfill the first independent CA$199 Quickstart customer journey | Settled production payment, signed webhook, idempotent entitlement, delivered API integration and explicit acceptance |

## 4. Evidence policy

Every status must be one of PASS, FAIL, BLOCKED, NOT RUN or PARTIAL. Attach exact branch, commit, workflow, environment, host, evidence artifact and cost provenance. A source change, CI pass, healthy model gateway, HTTP 200 or internal test checkout is not evidence of a paid, customer-accepted production outcome.

No feature is represented as live until its required runtime operation and independent readback have been observed.
