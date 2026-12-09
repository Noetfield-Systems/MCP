# Foundry Master Implementation Directive
**Version:** 1.0  
**Effective date:** 2026-12-09  
**Scope:** Foundry platform and its existing Noetfield integration ecosystem  
**Status:** Authoritative engineering direction; not a claim that all capabilities below are deployed.

## 1. Mission and commercial outcome

Foundry is the universal customer-facing access and commercial platform through which developers and organizations discover, connect, use, and pay for supported model, tool, agent, and application capabilities.

**Positioning:** *Build anywhere. Connect everything. Execute through Foundry.*

Foundry must not become another standalone coding agent. Its advantage is reliable interoperability across independently owned systems, with scoped authorization, context, execution handoff, verifiable outcomes, usage accounting, and a path to commercial delivery.

The architecture is a means to an economic outcome. The active near-term commercial priority remains the existing **CA$199 Public API Quickstart** defined by `docs/CURRENT-P0-EXECUTION.md` for the Dec 9, 2026–Jan 8, 2027 window: one public HTTPS API, up to three read-only GET tools, one real upstream call, and one configured MCP client. Preserve its existing checkout, scope, price, and exclusions. Deliver and collect for this bounded offer; do not let speculative platform expansion displace the first paid, independently accepted delivery.

This directive supplements existing product and operating documents. It does **not** supersede `CURRENT-P0-EXECUTION.md`, security policy, venture ownership, or current release procedures.

## 2. Explicit system ownership

| System | Sole responsibility | Must not become |
|---|---|---|
| **FOUNDRY / MCP** | Customer-facing platform, identity/consent, developer experience, capability catalog, account API keys, scoped integration access, commercial packaging and customer usage view | A duplicate model gateway, general-purpose agent runtime, scheduler, memory store, or verification authority |
| **HDIR** | Provider/model adapters, inference routing, fallback, provider policy, token/latency/cost observations | A second Foundry billing/tenant system or product-level agent orchestrator |
| **PLUGIN** | Reusable integration contracts, capability manifests, client packs, MCP/API adapters and distribution artifacts | A new owner of customer identity, runtime state, provider keys, or job scheduling |
| **VERIDCODE** | Independent coding-agent product: coding workflow, workspace UX, repository operations, bounded code execution and repair experience | A shared credential pool or an alternate portfolio execution authority |
| **EXECUTION-ENGINE** | Reusable composition, durable delivery adapters, artifact lifecycle and independent acceptance interfaces, using native owners | A second scheduler, inference gateway, memory store or organization registry |
| **NOETFIELD-RUNTIME / MOTOR / Runway** | Existing durable workflow, job, worker, lease, retry, heartbeat and execution contracts | A new parallel queue or copied job database |
| **SINA-HF-STATION** | Central model-provider access and routing support where already commissioned | Per-venture duplicated provider credentials |

Each venture retains its own identity, database, keys, treasury, entitlements, usage and customer obligations. Cross-system access must be explicit, scoped, revocable and auditable.

## 3. Four independent interoperability contracts

Do not describe every connection as generic “AI integration.” Each layer has a versioned contract, auth model, errors, quotas, telemetry and acceptance journey.

### 3.1 Model interoperability
- OpenAI-compatible BYOK API on the existing Foundry service: `GET /v1/models`, `POST /v1/chat/completions`, `GET /v1/usage`.
- Model identifiers are provider-qualified. Provider base URLs are fixed by server-side adapters; callers cannot supply arbitrary upstream URLs.
- Require the explicit `model:invoke` scope. Keep Model API-only and Developer key presets least-privileged.
- Support bounded text requests, documented tool schemas, tool-call messages and SSE streaming only where tests prove them.
- Reuse encrypted account-owned provider credentials. No plaintext key persistence or logs.
- Usage separates request count, input/output tokens, provider-reported actual cost, estimated/reserved cost, and unknown cost. Unknown remains null; never report zero as proof of free inference.
- BYOK is not a managed inference subscription, unlimited plan, code sandbox, or permission to resell provider capacity.

### 3.2 Tool interoperability
- Use the existing remote Streamable HTTP MCP endpoint and the current Foundry auth model.
- External MCP sources are explicit customer selections, live-revalidated against tool contracts/fingerprints before invocation, tenant-scoped and read-only by default.
- Upstream tool output is source evidence, not independent verification of a business or engineering outcome.
- Writes require a separate provider-specific contract, explicit owner authorization, allowlists, idempotency, readback and audit evidence. Do not expose arbitrary external write tools.

### 3.3 Agent interoperability
- Model API compatibility does not imply Agent API compatibility.
- Delegate through a versioned WorkPacket containing goal, tenant, authorized context references, owner, budget, idempotency key, job/session identity, permitted tools, deadline and expected evidence.
- Handoffs must define admission, accepted/blocked status, streaming events, cancellation, retry/recovery, artifact identity and durable receipt.
- Prefer native SDK, documented CLI, MCP, ACP or product API per client. Do not claim generic ACP or “universal agent” support without a real named-host operation.
- VeridCode remains an independently owned coding product. Foundry may call a published, authorized contract; it must not reuse VeridCode credentials or deploy its runtime as a hidden Foundry service.

### 3.4 Application interoperability
- SDKs and application APIs consume versioned Foundry capabilities with customer-scoped auth and explicit usage attribution.
- Keep application lifecycle, user data and deployment ownership with the application or its actual runtime owner.
- A published SDK package is not acceptance: run install, auth, one real call, usage readback and revocation in a clean client.

## 4. Roadmap and order of investment

Priority labels below govern engineering sequencing. They do not override the active commercial P0, and a feature is not “done” until the acceptance evidence in Section 7 exists.

### P0 — first commercially useful platform slice
1. **Developer Toolkit:** accurate quickstart, endpoint docs, API-key scopes, copyable config and diagnostics backed by live routes.
2. **Universal Model API (BYOK):** finish the account-scoped model endpoints and honest usage ledger on the existing Foundry service.
3. **Coding / Integration Packs:** package existing, tested integrations and client configurations. Start with one public API / read-only MCP workflow that can be sold and delivered now.
4. **Connect Once, Distribute Everywhere:** one capability manifest produces consistent, versioned MCP/API/CLI/client setup artifacts. Do not imply every client is supported.
5. **Commercial Quickstart:** preserve the existing CA$199 offer, checkout, webhook, fulfillment, acceptance and refund contracts. Distinguish test payment from settled production payment.

### P1 — expand after a proven use case
1. **Universal Agent Gateway:** only the handoff adapter and receipts needed to consume actual, independently owned agent runtimes. No new scheduler.
2. **Context interoperability:** reuse Foundry's authorized workspace/knowledge store and source permissions. No duplicate memory.
3. **VeridCode / Engineering as a Service:** connect only after its own production engine, sandbox, auth, evidence and cost path pass commissioning.
4. **Foundry Apps:** build only around an observed customer workflow with named owner and actual execution path.
5. **Economic model routing:** use HDIR telemetry to choose the least-cost model that meets an independently measured quality threshold.

### P2 — demand-led ecosystem expansion
1. Agent/integration marketplace only after there are real suppliers, consumers, entitlements, support, versioning, licensing and payout obligations.
2. Managed coding or work plans only after provider resale terms, concurrency capacity, abuse controls, full variable cost and margin are proven.
3. Broader distribution approvals only after named client installs and actual invocation receipts.

Do not build a marketplace shell, universal agent directory, unlimited Coding Plan or new application catalog merely to complete a roadmap.

## 5. Commercial execution

Sell scoped integration engineering now, and productize repeated delivery patterns only after completing them for a real use case.

**Current bounded offer:** CA$199 Public API Quickstart as defined in `CURRENT-P0-EXECUTION.md`.

**Potential separately scoped services** (quote-based, not included in the Quickstart): MCP/API migration, authentication repair, API integration, deployment/reliability repair, bounded integration optimization and maintenance.

Commercial truth rules:
- A page view, interest, draft proposal, payment link, checkout session, expired session or test-mode event is not revenue.
- Revenue requires an independently attributable settled payment, correct amount/currency, idempotent entitlement/fulfillment, delivered integration and explicit customer acceptance.
- Record provider cost only when evidenced. Include failed inference, runtime, storage, support and retries in unit economics.
- Before any managed-inference resale, confirm upstream redistribution terms, capacity and billing rights. Until then use BYOK.
- Never expose unlimited usage where provider or runtime spend is variable.

## 6. Integration release sequence

1. Read the canonical ownership docs and inspect current main, open PRs, build/release config and live service.
2. Complete the Foundry BYOK Model API and scoped Developer access on the existing service.
3. Validate the existing public MCP endpoint, authentication, selected read-only tools and cross-tenant denial.
4. Generate one PLUGIN pack from the actual capability manifest and validate a clean client setup.
5. Commission HDIR through existing provider routes with bounded tests and accurate cost telemetry.
6. Commission VeridCode only when its separate Engine service, isolated PostgreSQL, E2B workspace credential and supported model gateway are available.
7. Connect EXECUTION-ENGINE through existing MOTOR/Runway and native job contracts; pin sources, retain durable receipts and independent acceptance.
8. Preserve existing deployment pipelines. Merge only when required checks are green and the branch is conflict-free. Verify deployed SHA, runtime status, public health and authenticated operation after release.
9. Run the CA$199 customer delivery path independently. Do not count internal test accounts as external customers.

## 7. Definition of done: evidence required for every claim

| Claim | Required evidence |
|---|---|
| Model API works | Clean account/key, correct `model:invoke` scope, real bounded provider call, stream closure, usage readback, auth denial and cross-account denial |
| Tool integration works | Clean client initialize/list/call, current contract fingerprint, real upstream response, tenant denial, revocation |
| Agent integration works | Named host/version, documented protocol, real admission, session/job events, cancellation/recovery, artifact readback and durable receipt |
| Coding is verified | Pinned source revision, isolated sandbox, actual command/test exit code, failure/repair regression and independent evaluator |
| Runtime is durable | Lease/heartbeat, retry/idempotency, disconnect/reopen, worker interruption and recovery with no duplicate side effect |
| Integration pack is published | Reproducible manifest, versioned config, clean install, auth, real invocation, version readback and revoke |
| Payment is accepted | Production settled payment event, signature verification, idempotent fulfillment, correct entitlement, customer acceptance/refund reconciliation |
| Production release is accepted | Exact live commit SHA, deploy success, public readback and authenticated operation; DNS/edge cutover requires its own independent marker |
| Economic efficiency improves | Comparable workload, verified outcomes, total actual/estimated cost, retries, p50/p95 and baseline comparison |

Unit tests, mocks, CI, source code, a 200 health response or a remote tool response do not individually prove the rows above.

## 8. Operational safety and economics

- Least privilege for every key and adapter; exact tenant binding and revocation.
- Validate body sizes, tool schemas, file paths, external URLs, redirects, rate limits and request idempotency.
- No caller-controlled provider URL or SSRF-capable fetch.
- Use budget reservation and atomic enforcement before variable-cost work. Keep actual, estimated and unknown values distinct.
- No silent failover across unauthorized providers. A fallback is eligible only when the route is configured and budget-authorized; preserve original error and report the route used.
- No destructive database migrations or customer data changes without a tested rollback and compatibility evidence.
- Keep independent verification separate from generation and from upstream model/tool claims.
- Never expose secrets in PRs, logs, receipts, documentation or examples.

## 9. Source-of-truth documents

Before implementation, read and preserve:
- `docs/CURRENT-P0-EXECUTION.md` — current commercial P0 and acceptance.
- `docs/ARCHITECTURE.md` — current Foundry system design and known limitations.
- HDIR provider/router ownership and provider-cost semantics.
- PLUGIN `docs/08-EXECUTION.md` and `tests/ACCEPTANCE.md` — candidate status and 30-scenario acceptance.
- VERIDCODE `docs/RUNBOOK.md` and `services/agentic-engine/README.md` — separate product/runtime deployment requirements.
- EXECUTION-ENGINE `COMMISSIONING.md` and `INTEGRATION.md` — real commissioning receipts and known limits.

## 10. Reporting format

Every completed work packet records: objective, owning repo, branch/commit, changed files, tests, environment, deployment SHA, real operation, artifact/receipt ID and digest, actual/estimated/unknown cost, blocker, owner and next action.

Use statuses precisely: **PASS**, **FAIL**, **BLOCKED**, **NOT RUN**, or **PARTIAL**. Never replace a failed live acceptance with a mock and never infer deployment success from a successful CI run.

**Operating principle:** build reusable infrastructure only where it closes a tested customer journey or a proven system dependency. Ship bounded slices, preserve ownership, measure cost per independently verified success, and keep the real paid delivery moving.
