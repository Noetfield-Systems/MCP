# TDQS Baseline — 2026-12 (Phase Zero, measured)

**Generated:** 2026-12-10 (UTC) · **By:** Agent 2 (verification/execution) · **Tooling:** `mcp-tdqs@0.2.0` (specVersion 1.3) + direct MCP streamable-HTTP probes
**Rule honored:** no score value in this document is assumed from prior reports. Every number was read live during this measurement window (2026-12-10 01:40–01:55 UTC).

## 0. Headline

**The 2.9-vs-3.4 conflict is resolved by measurement: the current Glama score is B 3.4/5.0 (19 tools, scored 2026-12-09 07:36).** The weakest dimensions are Completeness (2/5) and Disambiguation (3/5). The deterministic TDQS lint of the live public surface passes (exit 0) but yields 37 concrete findings that define the Phase Five work list. The Builder (`/mcp/authorized`) surface is confirmed authenticated; its inventory requires a scoped grant and was not fabricated.

## 1. Current Glama result (fresh read, 2026-12-10)

| Field | Value |
| --- | --- |
| Listing | `https://glama.ai/mcp/connectors/io.github.Noetfield-Systems/mcp-foundry` |
| Server name | MCP Foundry |
| Listed description | "Build, test, publish and manage real MCP servers from APIs with a live developer studio." |
| **Total score** | **B 3.4 / 5.0** |
| Scored at | **2026-12-09 07:36** |
| Tools evaluated | **19** |
| Disambiguation | 3/5 |
| Naming Consistency | 4/5 |
| Tool Count | 3/5 |
| Completeness | **2/5** (weakest) |
| Qualitative notes (Glama) | "The eight planning_\* tools form a readable sequential pipeline with distinct stages, but the commercial cluster is muddy"; "several commercial tools feel like padding relative to the stated 'build, test & publish' scope". |

**Conflict resolution (historical evidence preserved, not overwritten):** the prior 2.9 report predates the 2026-12-09 evaluation and is superseded as "current" by this fresh read. The 3.4 report is confirmed accurate. Neither file is edited; this baseline supersedes both as the current claim.

## 2. Production endpoints verified live

### 2.1 Public directory — `https://mcp.noetfield.com/mcp/foundry`

- `POST initialize` → **200**, `protocolVersion: 2025-03-26`, `serverInfo: {"name":"MCP Foundry Directory","version":"0.1.0"}`, capabilities `tools.listChanged` + `resources.listChanged`.
- `POST tools/list` → **200**, **19 tools**. Full inventory captured (names, descriptions, param schemas) and archived in the evidence JSON alongside this file.
- Health: `GET /healthz` → **200** `{"ok":true,"product":"MCP Foundry","store":"postgres","protocol":"2026-07-28"}`.

### 2.2 Authenticated Builder — `https://mcp.noetfield.com/mcp/authorized`

- `POST initialize` (no credentials) → **401** `{"error":"MCP_AUTHORIZATION_REQUIRED"}`.
- **Real limitation, precisely stated:** the Builder `tools/list` inventory cannot be enumerated without an OAuth grant / scoped Bearer key. No credentials were requested, used, or stored. The Builder-surface audit therefore proceeds via **source-code review of the repo** (Phase Two), which does not require production credentials.

## 3. Deterministic TDQS lint (model-free stage, exit 0)

Command: `npx -y mcp-tdqs@latest lint --url https://mcp.noetfield.com/mcp/foundry --server-name mcp-foundry --format json`

- `specVersion 1.3`, server `mcp-foundry`, `toolCount 19`, **37 findings**:
  - **16 × `undocumented-parameters` (warning)** — 0% parameter-schema description coverage. Affected: all 8 `planning_*` tools (`input_json` as an undescribed string param), `agent_integration_evidence_check`, `assess_commerce_readiness`, `recommend_commercial_action`, `verify_residual_pain`, `search_servers`, `get_server_tools`, `discover_provider_integrations`, `recommend_commercial_offer` (8 params, 0 described).
  - **19 × `no-output-schema` (info)** — every tool lacks `outputSchema`.
  - **2 × `shadow-candidate`** — `agent_integration_evidence_check` and `assess_commerce_readiness` flagged against cheaper sibling `get_server_tools` (invocation cost 5 vs 1).
- **Score-stage limitation:** `tdqs score` requires an OpenAI-compatible endpoint (`TDQS_BASE_URL`/`TDQS_API_KEY`/`TDQS_MODEL`) or `--hosted` with a site key. None are provisioned in this execution environment, so the model-scored local reproduction was **not run**; the authoritative score remains Glama's §1 result. The lint stage is the keyless deterministic component and ran successfully.

## 4. Repository ↔ deployment correlation

- Repo HEAD (`main`): `83693b4a176da59ae0566eb328a0d55e75f85b11` — "Retry Foundry container cold-start 503 with external source readback" (2026-12-09T23:27:11Z).
- Production `serverInfo.version`: `0.1.0` (directory service label, not a git SHA). Manifest identity: `io.github.Noetfield-Systems/mcp-foundry`.
- **Deployed SHA is not externally verifiable today**: `/healthz` exposes `ok/product/store/protocol` only; `x-foundry-runtime: cloudflare` carries no SHA. **Phase Nine action:** add a build marker (git SHA) to `/healthz` and assert it in the deploy workflow, so future baselines can verify production ↔ HEAD equality by probe.

## 5. What this baseline feeds (execution order)

| Step | Input from this baseline |
| --- | --- |
| 2–3. Builder lifecycle audit + completeness | Completeness 2/5 is the weakest dimension; missing explicit **update** and **upstream-test** Builder tools are the known lifecycle gaps to audit against source, then fix. |
| 3–4. Disambiguation / naming | Glama names the **commercial cluster as muddy** and padding-adjacent relative to the declared scope; `recommend_commercial_action`/`get_commercial_offers`/`discover_stuck_signals`/`verify_residual_pain` boundaries need redefinition or removal. |
| 5. Tool definitions | Deterministic list: **16 tools need parameter descriptions**, **19 tools need `outputSchema`**. |
| 7. CI quality gate | `npx mcp-tdqs@latest lint --url <endpoint> --fail-on warning` (exit-code semantics verified). |
| 9–10. Deploy + fresh score | Deploy must produce a SHA-verifiable receipt (§4); a fresh Glama read closes the loop. |

## 6. Evidence index

- `phase-zero/tools_public.json` — full `tools/list` receipt (public surface).
- `phase-zero/tdqs_lint_live.json` — full lint output (37 findings).
- `phase-zero/tdqs_help.txt` — CLI usage/exit-code semantics.
- Probes: initialize/tools-list/healthz receipts quoted in §2.

*Historical records (`docs/TDQS-CATALOG-RECONCILIATION.md` and prior scoring reports) are preserved untouched. This file is the current baseline going into the execution order.*
