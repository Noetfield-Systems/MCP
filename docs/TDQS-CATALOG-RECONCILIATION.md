# Public catalog and TDQS reconciliation

**Audit date:** 2026-12-09  
**Main revision inspected:** `1f793a9872eaf70e3e503d127146a25097176345`

## Exact Glama listing — latest live read

- Listing: [MCP Foundry connector](https://glama.ai/mcp/connectors/io.github.Noetfield-Systems/mcp-foundry)
- Public endpoint: `https://mcp.noetfield.com/mcp/foundry`
- Health: **Healthy**, reported uptime 100% over the prior 24 hours.
- Last Glama test: **2026-12-09 01:18** (Glama page local timestamp), 19 tools.
- Latest displayed TDQS: **C / 2.9 of 5.0**, scored **2026-12-07 06:11** across 19 tools.
- Dimensions: disambiguation 3/5, naming consistency 3/5, tool count 3/5, completeness 2/5.
- Listing metadata still says **“MCP Foundry — Build, Test & Publish MCP Servers”** and describes the original API-to-MCP builder positioning. The live homepage and developer docs now use the updated “Integration engineering for AI agents” positioning.

The older Glama page snapshot crawled by another index on December 4 showed 15 tools and B / 3.0. That is historical; it is not the latest live page. Do not cite it as the current result.

### What the current TDQS actually criticizes

- **Disambiguation (3/5):** the `planning_*` cluster has subtle boundaries between create, compile, prepare, revise and critique; commercial offers, recommendation and readiness also overlap.
- **Naming (3/5):** `planning_*` uses a resource-prefix convention rather than the rest of the catalog's action-first pattern. `agent_integration_evidence_check` is another noun-phrase outlier.
- **Tool count (3/5):** 19 tools is considered somewhat heavy for the declared public purpose.
- **Completeness (2/5):** the anonymous directory endpoint does not expose direct create/test/publish/update/delete server lifecycle operations.


## Current source and live endpoint comparison

The public production endpoint currently returns **19 anonymous tools**. The latest Glama test also sees 19 tools, so the tool-count discrepancy has been reconciled; its current score is no longer the older 15-tool/B 3.0 snapshot.

The public directory and authenticated Builder are intentionally different contracts:

- `/mcp/foundry` is the public directory. It exposes public discovery, planning, source-readiness and offer tools. With a valid scoped Bearer credential, this endpoint can additionally expose the corresponding owner-scoped Builder tools.
- `/mcp/authorized` is the OAuth-protected Directory/Builder contract. It requires the existing authorization flow and scopes such as `builder:read`, `builder:write`, and, where needed, `managed:invoke`.
- Private managed server endpoints are owner-scoped and are not part of the anonymous Glama catalog.

The authenticated ChatGPT Foundry connection returned the account identity and owned-server list under the granted Builder scopes. That proves named-client authentication and account-scoped listing, not customer adoption or upstream execution.

The current connected ChatGPT tool catalog does **not** expose `test_readonly_tool`, `list_owned_read_tools` or `invoke_owned_read_tool` (even though the authenticated identity includes the `managed:invoke` scope). The two private owned servers inspected through `inspect_owned_server` each have one configured GET operation but report `upstream_tested: false`; their usage readback is zero calls. Therefore the existing v0.2.5 ChatGPT surface currently proves account management and publication, not upstream testing or daily execution of those private integrations. Preserve the submitted package as directed; do not describe these servers as operational until an authorized client with the managed-invocation tool actually executes and reads back an outcome.

## Interpretation of the score

The low completeness dimension is consistent with Glama evaluating the anonymous public catalog while the Registry title advertises the broader Build/Test/Publish product. The owner-scoped Builder operations are deliberately authenticated and therefore are not available to an unauthenticated scanner. Do not expose private write operations merely to improve a directory score.

The correct next step is to claim the Glama listing and, if Glama supports it for this connector, configure an owner-controlled test profile for the authenticated Builder surface, then request a fresh scan. No Glama ownership or rescan action was available through the connected tools during this audit. Do not claim an improved score until Glama publishes a new result.

## Tool-quality work in this change

- Public search now states that it searches only published public records and does not test upstream health.
- Public tool-catalog inspection now states that it returns definitions only and does not invoke tools.
- Planning tools now have distinct task-selection guidance and explicit non-execution boundaries.
- Contract tests compare the anonymous public endpoint, OAuth Builder endpoint, and standalone native surface separately.
- The public site and README distinguish guided engineering, authenticated operations, and evidence boundaries.

## Remaining public metadata

The GitHub repository currently has no repository description, no homepage URL and no topics set. Recommended values:

- **Description:** `Integration engineering for AI agents: build, migrate, repair, optimize and verify MCP/API integrations.`
- **Homepage:** `https://mcp.noetfield.com`
- **Topics:** `mcp`, `model-context-protocol`, `ai-agents`, `api-integration`, `integration-engineering`, `openapi`, `streamable-http`, `oauth`, `workflows`.

The available GitHub connector supports repository content changes but does not expose a repository-settings write action. The README and product pages can be corrected here; repository description/homepage/topics still require an owner-authorized repository-settings update. No false update is claimed.
