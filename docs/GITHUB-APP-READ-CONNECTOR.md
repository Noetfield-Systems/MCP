# GitHub App selected-repository read connector — source-only

This is not GitHub social sign-in, the existing GitHub OAuth App (`read:user`), a new provider backend, or a GitHub App installation. Existing public GitHub and World Bank templates are independent. The optional `createGitHubAppReader` adapter integrates with the existing authenticated native MCP registry and existing `safeGet` DNS-pinned, host-bound, no-redirect transport. Disabled until a reviewed server-side broker is supplied to `foundryMcp`; no credential storage, issuance or actual private repository connection in this change.

## Read policy

An explicitly scoped authenticated owner needs both `github-app:read` and `builder:read` (for receipt readback). A legacy unscoped credential cannot use the new tools. A separately commissioned owner authority supplies verified App ID, installation ID, proof reference, owner/connection ID, selected repository ID, non-suspended/non-revoked status, and a one-repository installation token with expiry <= 1 hour and only the required metadata/contents/pull_requests **read** permissions. No API key or token is accepted from a model argument. No JWT or installation token mint was implemented or executed. The broker must verify this installation identity at the provider and scope the token by `repository_ids`; any write/admin or unknown permission fails closed. The adapter verifies the actual token's `GET /installation/repositories?per_page=2` returns exactly one selected repository with the expected ID before reading it. No arbitrary URL/ref access, no mutation, no file bodies, no raw provider account data. All responses are bounded metadata.

Optional authenticated tools: `github_app_read_repository`, `github_app_list_branches`, `github_app_list_pull_requests`, `github_app_get_pull_request`. All use existing `mcp_invocation_events` tracked-tool receipt; new tools withhold their result if durable receipt persistence fails. A successful read is provider-reported data, not independent verified write/customer outcome. Independent owner receipt readback remains `get_client_invocation_receipt`; no new receipt database. The existing branded public MCP Directory contract remains unchanged.

Future `agent/*` branch + PR contract is explicitly disabled. Separate owner-approved write permission, exact base SHA, idempotent agent branch creation, protected branch exclusion, PR readback and durable verified receipt are prerequisites, not supported functionality here.

## Current evidence and commissioning

Latest main at the preceding audit (3c2a2a1d8899cc5d8748bf043908a4506fd23a21, 21 Dec 2026) had source CI and multi-tenant acceptance PASS, but production external and browser acceptance failed before operation because they observed 2a94badcfa7b7bc392d3fdcb51f6e2bbcf535273 instead of the expected SHA; market starter acceptance was cancelled. Do not describe this as a validated GitHub App connection or a provider-specific failure. Existing World Bank Canada acceptance is implemented in scripts/live-market-starters.mjs as actual public read and durable readback; this source-only change doesn't rerun it, mint a new API key or demonstrate a first external client. Existing API key expiry/revocation acceptance in scripts/live-scoped-agent.mjs is independent and does not prove a particular named client is still authorized.

Commissioning requires existing owner authority to approve one App installation and repository, actual app identity and consent verification, scope-restricted ephemeral token broker, secure server-side delivery, independent selected-repo readback, persisted request receipt, and exact current deployed source proof. No new external connection or provider call, account change, token mint, live credential inspection, paid charge, or deployment was made. Review official documentation before configuring:
- https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app
- https://docs.github.com/en/rest/apps/installations
- https://docs.github.com/en/rest/branches/branches
- https://docs.github.com/en/rest/pulls/pulls
