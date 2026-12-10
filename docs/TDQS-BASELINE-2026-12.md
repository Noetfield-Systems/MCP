# TDQS Baseline — 2026-12 (Phase Zero, measured)

**Generated:** 2026-12-10T01:46:00Z · **By:** Agent 2 (verification/execution) · **Tooling:** `mcp-tdqs@0.2.0` lint (specVersion 1.3) + direct MCP streamable-HTTP probes
**Rule honored:** no score value is asserted anywhere in this document that was not read from a live source. Nothing is copied from the conflicting historical reports.

## 1. Result in one line

The public production surface is live and protocol-conformant (19 tools inventoried); the authenticated surface correctly refuses anonymous access; deterministic TDQS lint runs green against the live endpoint and yields a precise, actionable defect list; the current Glama score is **not readable from this execution environment** (every attempt and its exact failure is recorded below), so the historical 2.9-vs-3.4 conflict remains deliberately unresolved rather than resolved by assumption.

## 2. Live endpoint receipts (exact)

| Probe | `POST initialize` | `GET` | protocolVersion | `serverInfo` | `tools/list` |
| --- | --- | --- | --- | --- | --- |
| `https://mcp.noetfield.com/mcp/foundry` | **200** | 405 (POST-only, correct) | `2025-06-18` | `{"name":"MCP Foundry Directory","version":"0.1.0"}` | **200 — 19 tools** |
| `https://mcp.noetfield.com/mcp/authorized` (no token) | **401** `{"error":"MCP_AUTHORIZATION_REQUIRED"}` | 401 | — | — | not enumerable |

Session behavior: the public endpoint is **stateless** — no `mcp-session-id` header is issued; `tools/list` succeeds without a session. Recorded because Builder-client guidance must not assume session affinity.

## 3. Public tool inventory (19, captured live, machine-readable companion in JSON)

`open_foundry_app`, `agent_integration_evidence_check`, `planning_prepare`, `planning_inspect_context`, `planning_research`, `planning_compare_options`, `planning_create`, `planning_critique`, `planning_revise`, `planning_compile`, `discover_stuck_signals`, `verify_residual_pain`, `recommend_commercial_action`, `assess_commerce_readiness`, `search_servers`, `get_server_tools`, `discover_provider_integrations`, `get_commercial_offers`, `recommend_commercial_offer`.

Authenticated Builder inventory is intentionally **not fabricated here**: `/mcp/authorized` enforces its boundary (401), and no credentials were requested, used, or stored by this probe. A scoped grant from the owner is a named input for Phase One.

## 4. Deterministic TDQS lint (no model, exit 0, specVersion 1.3)

Command: `npx -y mcp-tdqs@latest lint --url https://mcp.noetfield.com/mcp/foundry --server-name mcp-foundry --format json`

- `undocumented-parameters` warnings: **16 tools report 0% parameter-schema description coverage** (notably `recommend_commercial_offer` — 8 parameters, 0 described; all 8 `planning_*` tools; `search_servers`; `get_server_tools`; `discover_provider_integrations`; `agent_integration_evidence_check`; `assess_commerce_readiness`; `recommend_commercial_action`; `verify_residual_pain`).
- `no-output-schema` info: **19 of 19 tools** lack `outputSchema`.
- Shadow prefilter candidates: `agent_integration_evidence_check` and `assess_commerce_readiness` (cheaper sibling `get_server_tools`, invocation cost 5 vs 1).

These are the deterministic, model-free Phase Five targets: parameter `description` coverage and `outputSchema` presence.

## 5. Glama listing — what is and is not known

- Listing existence: **confirmed** via search index (title: "MCP Foundry — Build, Test & Publish MCP Servers").
- Current score/tier/dimensions/timestamp: **not readable from this environment**. Attempts, with exact failures:
  1. WebFetch listing → HTTP 408 timeout
  2. WebFetch listing (retry) → HTTP 408 timeout
  3. WebFetch tools subpage → converter error (`NoneType`)
  4. Direct curl → TLS handshake failure (curl exit 35)
- **Consequence:** the historical 2.9 and 3.4 reports stay on record as history; neither is adopted. The fresh Glama read (Execution step 10) must be performed from a network that can reach `glama.ai`.

## 6. Repository ↔ production correlation

- Repo HEAD at measurement: `83693b4a176da59ae0566eb328a0d55e75f85b11` (`main`).
- Canonical manifest (`server.json`): identity `io.github.Noetfield-Systems/mcp-foundry`, **version 0.2.0**, remote `https://mcp.noetfield.com/mcp/foundry`.
- Runtime `serverInfo.version` is `0.1.0` — the directory server's own label, not a git SHA and not the manifest version. Exact deployed-SHA verification is defined for Phase Nine (server-side build marker + deploy receipt); it is not asserted here.

## 7. Historical evidence preservation

This file does **not** overwrite or edit any prior record. `docs/TDQS-CATALOG-RECONCILIATION.md` and the prior scoring reports remain untouched; they are superseded as *current claims* only by a future fresh Glama read, not by this baseline.

## 8. Direct feeds into the execution order

- **Phase One (tool audit):** live inventory + descriptions + schemas captured in the JSON companion.
- **Phase Five (schemas/descriptions):** deterministic gap list in §4.
- **Phase Seven (CI gate):** `npx mcp-tdqs@latest lint --url <endpoint> --fail-on warning` is the reproducible gate command (verified against the live endpoint here).
- **Phase Nine/Ten:** deployed-SHA receipt method (§6) and fresh Glama read requirement (§5).
