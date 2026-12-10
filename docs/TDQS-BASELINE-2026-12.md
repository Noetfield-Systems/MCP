# TDQS Baseline — 2026-12 (Phase Zero, measured)

**Generated:** 2026-12-10 (UTC) · **By:** Agent 2 (verification/execution) · **Tooling:** `mcp-tdqs@0.2.0` (specVersion 1.3) + direct MCP streamable-HTTP probes
**Rule honored:** no score value in this document is assumed from prior reports. Every number was read live during this measurement window (2026-12-10 01:40–02:10 UTC).

## 0. Headline

**The 2.9-vs-3.4 conflict is resolved by measurement: the current Glama score is B 3.4/5.0 (19 tools, scored 2026-12-09 07:36).** The weakest dimensions are Completeness (2/5) and Disambiguation (3/5). The deterministic TDQS lint of the live public surface passes (exit 0) but yields 37 concrete findings that define the Phase Five work list. The Builder (`/mcp/authorized`) surface is confirmed authenticated; its inventory requires a scoped grant and was not fabricated.

## 1. Current Glama result (fresh read, 2026-12-10)

| Field | Value |
| --- | --- |
| Listing | `https://glama.ai/mcp/connectors/io.github.Noetfield-Systems/mcp-foundry` |
| Server name | MCP Foundry — Build, Test & Publish MCP Servers |
| Listed description | "Build, test, publish and manage real MCP servers from APIs with a live developer studio." |
| **Total score** | **B 3.4 / 5.0** |
| Scored at | **2026-12-09 07:36** |
| Tools evaluated | **19** |
| Disambiguation | 3/5 |
| Naming Consistency | 4/5 |
| Tool Count | 3/5 |
| Completeness | **2/5** (weakest) |
| Glama's named findings | (a) `agent_integration_evidence_check` breaks verb-first naming; (b) commercial cluster is muddy — `recommend_commercial_action` vs `recommend_commercial_offer`, and `discover_stuck_signals` vs `verify_residual_pain` vs `get_commercial_offers` read as variations on one concept; (c) **the evaluated surface lacks create / validate-test / publish / update-server operations despite the listing title claiming build, test & publish scope** (this is the Completeness 2/5 driver); (d) `search_servers` references a non-existent "authenticated list_my_servers" tool. |

**Conflict resolution (historical evidence preserved, not overwritten):** the prior 2.9 report predates the 2026-12-09 evaluation and is superseded as "current" by this fresh read. The 3.4 report is confirmed accurate. Neither historical file is edited; this baseline supersedes both as the current claim.

## 2. Production endpoints verified live

### 2.1 Public directory — `https://mcp.noetfield.com/mcp/foundry`

- `POST initialize` → **200**, `protocolVersion: 2025-03-26`, `serverInfo: {"name":"MCP Foundry Directory","version":"0.1.0"}`, capabilities `tools.listChanged` + `resources.listChanged`.
- `POST tools/list` → **200**, **19 tools**. Full inventory (names, descriptions, param schemas, annotations) archived in the evidence JSON committed alongside this file.

### 2.2 Authenticated Builder — `https://mcp.noetfield.com/mcp/authorized`

- `POST initialize` (no credentials) → **401** `{"error":"MCP_AUTHORIZATION_REQUIRED"}`.
- **Real limitation, precisely stated:** the Builder `tools/list` inventory cannot be enumerated without an OAuth grant / scoped Bearer key. No credentials were requested, used, or stored. Per the security boundary (never expose authenticated write operations anonymously to satisfy a scorer), the Builder-surface audit proceeds via **source-code review of the repo** (Phase Two), which does not require production credentials.

### 2.3 Health

- `GET /healthz` → **200** `{"ok":true,"product":"MCP Foundry","store":"postgres","protocol":"2026-07-28"}`.

## 3. Public tool inventory (19, captured live)

| Tool | Params | desc chars | Notes |
| --- | --- | --- | --- |
| open_foundry_app | — | 203 | MCP Apps host tool |
| agent_integration_evidence_check | `observed` | 265 | naming outlier per Glama |
| planning_prepare | `input_json` | 348 | undescribed string param |
| planning_inspect_context | `input_json` | 287 | undescribed string param |
| planning_research | `input_json` | 323 | undescribed string param |
| planning_compare_options | `input_json` | 317 | undescribed string param |
| planning_create | `input_json` | 344 | undescribed string param |
| planning_critique | `input_json` | 318 | undescribed string param |
| planning_revise | `input_json` | 281 | undescribed string param |
| planning_compile | `input_json` | 314 | undescribed string param |
| discover_stuck_signals | — | 133 | commercial cluster (muddy) |
| verify_residual_pain | `id` | 151 | commercial cluster (muddy) |
| recommend_commercial_action | `id` | 117 | commercial cluster (muddy) |
| assess_commerce_readiness | `app_type`, `files` | 257 | commercial cluster |
| search_servers | `query` | 275 | references nonexistent Builder tool per Glama |
| get_server_tools | `slug` | 229 | |
| discover_provider_integrations | `query` | 199 | |
| get_commercial_offers | — | 106 | commercial cluster (muddy) |
| recommend_commercial_offer | 8 params | 165 | commercial cluster (muddy) |

## 4. Deterministic TDQS lint (model-free stage, exit 0)

Command: `npx -y mcp-tdqs@latest lint --url https://mcp.noetfield.com/mcp/foundry --server-name mcp-foundry --format json`

- `specVersion 1.3`, server `mcp-foundry`, `toolCount 19`, **37 findings**:
  - **16 × `undocumented-parameters` (warning)** — 0% parameter-schema description coverage. Affected: all 8 `planning_*` tools, `agent_integration_evidence_check`, `assess_commerce_readiness`, `recommend_commercial_action`, `verify_residual_pain`, `search_servers`, `get_server_tools`, `discover_provider_integrations`, `recommend_commercial_offer` (8 params, 0 described).
  - **19 × `no-output-schema` (info)** — every tool lacks `outputSchema`.
  - **2 × `shadow-candidate`** — `agent_integration_evidence_check` and `assess_commerce_readiness` flagged against cheaper sibling `get_server_tools` (invocation cost 5 vs 1).
- **Score-stage limitation:** `tdqs score` requires an OpenAI-compatible endpoint (`TDQS_BASE_URL`/`TDQS_API_KEY`/`TDQS_MODEL`) or `--hosted` with a site key. None are provisioned in this execution environment, so the model-scored local reproduction was **not run**; the authoritative score remains Glama's §1 fresh read. The lint stage is the keyless deterministic component and ran successfully (exit 0).

## 5. Repository ↔ deployment correlation

- Repo HEAD (`main`): `83693b4a176da59ae0566eb328a0d55e75f85b11` — "Retry Foundry container cold-start 503 with external source readback" (2026-12-09T23:27:11Z).
- Production `serverInfo.version`: `0.1.0` (directory service label, not a git SHA). Registry identity: `io.github.Noetfield-Systems/mcp-foundry`.
- **Deployed SHA is not externally verifiable today**: `/healthz` exposes `ok/product/store/protocol` only; `x-foundry-runtime: cloudflare` carries no SHA. **Phase Nine action:** add a build marker (git SHA) to `/healthz` and assert it in the deploy workflow, so future baselines can verify production ↔ HEAD equality by probe.

## 6. What this baseline feeds (execution order)

| Step | Input from this baseline |
| --- | --- |
| 2. Builder lifecycle audit + completeness (highest engineering priority) | Completeness 2/5 driver: evaluated surface lacks explicit update / upstream-test lifecycle operations. Audit against source, then fix without breaking the auth boundary. |
| 3. Disambiguation | Commercial cluster boundaries per Glama's named findings (§1). |
| 4. Naming | `agent_integration_evidence_check` verb-first outlier. |
| 5. Tool definitions | Deterministic list: **16 tools need parameter descriptions**, **19 tools need `outputSchema`**. |
| 7. CI quality gate | `npx mcp-tdqs@latest lint --url <endpoint> --fail-on warning` (exit-code semantics verified). |
| 9–10. Deploy + fresh score | Deploy must produce a SHA-verifiable receipt (§5); a fresh Glama read closes the loop. |

## 7. Machine-readable summary

```json
{
  "baseline": "TDQS-BASELINE-2026-12",
  "phase": "Phase Zero",
  "generated_at_utc": "2026-12-10",
  "measurement_window_utc": "2026-12-10 01:40-02:10",
  "glama_current": {
    "total": 3.4, "tier": "B", "scored_at": "2026-12-09 07:36", "tool_count": 19,
    "dimensions": {"disambiguation": 3, "naming_consistency": 4, "tool_count": 3, "completeness": 2}
  },
  "conflict_resolution": "3.4 current; 2.9 superseded as stale; historical records preserved untouched",
  "endpoints": {
    "public": {"url": "https://mcp.noetfield.com/mcp/foundry", "initialize": 200, "tools_list": 200, "tools": 19,
      "server_info": {"name": "MCP Foundry Directory", "version": "0.1.0"}},
    "authorized": {"url": "https://mcp.noetfield.com/mcp/authorized", "initialize_no_credentials": 401,
      "error": "MCP_AUTHORIZATION_REQUIRED"}
  },
  "deterministic_lint": {"exit_code": 0, "spec_version": "1.3", "tool_count": 19, "findings_total": 37,
    "by_rule": {"no-output-schema": 19, "undocumented-parameters": 16, "shadow-candidate": 2}},
  "repo_head": {"sha": "83693b4a176da59ae0566eb328a0d55e75f85b11", "branch": "main",
    "subject": "Retry Foundry container cold-start 503 with external source readback",
    "committed_at": "2026-12-09T23:27:11Z"},
  "deployed_sha_externally_verifiable": false,
  "score_stage_limitation": "tdqs score requires TDQS_BASE_URL/TDQS_API_KEY/TDQS_MODEL or --hosted key; not provisioned in execution environment; authoritative score remains Glama fresh read"
}
```

*Historical records (prior TDQS reports) are preserved untouched. This file is the current baseline going into the execution order.*
