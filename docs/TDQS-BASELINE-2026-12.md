# MCP Foundry — TDQS baseline (December 2026)

**Record assembled:** 2026-12-10T03:22:00Z  
**Repository:** `Noetfield-Systems/MCP`  
**Current main:** `9bb46e88eba4ef8f9e63cdfdbd0f93084772981b`  
**Public endpoint:** https://mcp.noetfield.com/mcp/foundry  
**Authenticated Builder endpoint:** https://mcp.noetfield.com/mcp/authorized

## 1. Published Glama baseline

Source: [Glama listing](https://glama.ai/mcp/connectors/io.github.Noetfield-Systems/mcp-foundry).

| Measure | Verified observation |
|---|---:|
| Overall TDQS | **3.4 / 5.0** |
| Tier | **B** |
| Scoring time displayed by Glama | 2026-12-09 07:36 (timezone not shown) |
| Evaluated tools | 19 |
| Completeness | 2 / 5 |
| Disambiguation | 3 / 5 |
| Naming consistency | 4 / 5 |
| Tool count | 3 / 5 |
| Health displayed | Healthy |
| Uptime displayed | 100% in the preceding 24 hours |
| Latest test time displayed | 2026-12-09 23:13 (timezone not shown) |

The listing did not expose an independently attributable numeric server-coherence subscore or individual per-tool numeric scores in the snapshot captured for this record. Those fields are **not inferred**. The observed listing did expose tool-level findings and examples of overlapping purpose.

### Findings shown by Glama

- Completeness: the listing's public contract did not expose the authenticated Builder lifecycle implied by the product's broader Build / Test / Publish promise.
- Disambiguation: the commercial and evidence tools require sharper boundaries.
- Naming: `agent_integration_evidence_check` is the notable verb/noun-order outlier.
- Tool count: 19 tools is a substantial mixed-domain catalog; tool removal or endpoint splitting must be justified by actual user selection and product coherence, not score manipulation.

### Public tool inventory observed in the production MCP smoke test

The external SDK acceptance logged the following 19 names at 2026-12-10T03:19:31Z:

1. `open_foundry_app`
2. `agent_integration_evidence_check`
3. `planning_prepare`
4. `planning_inspect_context`
5. `planning_research`
6. `planning_compare_options`
7. `planning_create`
8. `planning_critique`
9. `planning_revise`
10. `planning_compile`
11. `discover_stuck_signals`
12. `verify_residual_pain`
13. `recommend_commercial_action`
14. `assess_commerce_readiness`
15. `search_servers`
16. `get_server_tools`
17. `discover_provider_integrations`
18. `get_commercial_offers`
19. `recommend_commercial_offer`

The production smoke test reported protocol `modern`, public health `PASS`, and directory `PASS`. It verified the anonymous public catalog only; it did not establish the new post-merge Builder revision was deployed.

## 2. Source and deployed-runtime reconciliation

| Item | Value | Evidence / interpretation |
|---|---|---|
| Main merge SHA | `9bb46e88eba4ef8f9e63cdfdbd0f93084772981b` | GitHub main ref after PR #289 merge |
| Live `/api/status` SHA | `fc53207679c7085414a8047472ad79ee2327e8ea` | Live endpoint returned HTTP 200 |
| Live SHA commit message | `Stop forwarding retired Railway Fabric credential to runtime` | GitHub commit lookup; 2026-12-09T23:07:21Z |
| Runtime health | Pass | External production SDK acceptance |
| SHA convergence | **Fail / not deployed** | Main acceptance expected `9bb46e8...`, runtime continued reporting `fc53207...` after retries |

The mismatch is a genuine deployment/release convergence issue. The post-merge code is in main, but the production endpoint did not report the merged source commit during the acceptance window. No change was made to the reported SHA, no DNS or runtime cutover was attempted, and no production deployment is claimed.

The runtime implementation passes `FOUNDRY_RELEASE_SHA` into the container as `GIT_COMMIT_SHA`. The repository's Cloudflare cutover notes specify that this binding must equal the exact deployed revision. The Cloudflare control plane and its production variable binding were not available through the connected tools in this session. The existing runtime is therefore left untouched pending an authorized release operation through the established control plane.

## 3. MCP surfaces and authorization boundaries

| Surface | Endpoint | Anonymous behavior | Authenticated behavior |
|---|---|---|---|
| Public Directory / Native Foundry | `/mcp/foundry` | Public discovery, advisory and catalog tools | Optional bearer credential enables owner-scoped Builder tools |
| OAuth Builder | `/mcp/authorized` | Returns OAuth challenge | Authenticated, resource-bound Builder catalog |

Builder operations are scoped by `builder:read` or `builder:write` and owner-filtered. No Builder write tool was added to the anonymous catalog.

Glama supports test profiles for none, API Key and OAuth2. The listing's account-specific test-profile configuration could not be inspected or changed from this session. The public score above must not be described as having evaluated authenticated Builder tools.

## 4. PR #289 — implementation merged, production deployment pending

PR: https://github.com/Noetfield-Systems/MCP/pull/289

Merged changes:
- `update_server`: owner-scoped server metadata update.
- `update_server_tool`: owner-scoped edit of an existing GET tool; published revision remains live until re-publication.
- `validate_server`: local definition validation; no upstream call and no publication.
- `test_readonly_tool` and `inspect_owned_server`: exposed consistently on both authenticated Builder surfaces.
- Tool scopes, owner isolation and the anonymous Directory boundary retained.
- Native and OAuth live acceptance scripts extended to test update, validate, real upstream GET, publish and revision evidence.

CI for the PR passed `npm run check`, `npm test`, PostgreSQL migration checks and the public MCP contract tests. The post-merge production acceptance run passed the public SDK/website/database smoke test, but exact runtime SHA convergence failed. The new authenticated lifecycle is consequently **merged and CI-verified, not yet production-verified**.

## 5. Measurement policy and next gate

The next deterministic gate is the pinned `mcp-tdqs@0.2.0` CLI against actual MCP `tools/list` snapshots exported from source for:
- anonymous public catalog;
- authenticated native Builder;
- authenticated OAuth Builder.

The exporter must perform `tools/list` only and must not call any tool. The lint gate is `--fail-on error`. Model scoring is a separate operation and must use a fixed, calibrated OpenAI-compatible model; initial score gate is tier B. A lint pass is **not** a TDQS score.

A fresh Glama assessment is still required for the published overall score, server-coherence results and per-tool findings. Do not claim TDQS 4.0+ until Glama has re-scored the live deployed endpoint and the evaluated auth profile is recorded.
