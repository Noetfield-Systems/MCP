# Official MCP connectivity and compatibility

**Audit date:** 2026-12-09  
**Purpose:** distinguish official provider capabilities from what the current Foundry external-MCP importer can actually connect and execute. This is a compatibility assessment, not a claim that every provider is installed, authorized, or customer-tested.

## Foundry's current external-MCP contract

The existing engine in `src/external-mcp.mjs` is reused by the Launch page, Foundry Chat and native Workflows.

- **Transport:** remote HTTPS Streamable HTTP only. The importer does not launch local `stdio` processes and does not provide an SSE fallback.
- **Endpoint shape:** public, routable HTTPS endpoints. URL query strings and fragments are rejected. Arbitrary custom headers are not configurable.
- **Authentication:** public/no-auth, an encrypted owner-supplied Bearer credential, or an OAuth token from an already configured and connected Foundry outbound provider. This is **not** generic remote MCP OAuth/DCR onboarding.
- **Discovery:** up to 100 catalog tools can be inspected; at most 20 selected operations can be saved per source.
- **Import filter:** only tools whose provider declaration includes `annotations.readOnlyHint === true` and does not declare `destructiveHint === true` are eligible. These annotations are provider claims, not proof of safety or authorization. The user must select the exact operations they are authorized to use.
- **Execution:** each invocation reopens the source, checks the saved contract fingerprint, validates arguments and enforces the owner's selected-tool list. A changed schema is rejected as `EXTERNAL_CONTRACT_CHANGED`.
- **Write boundary:** imported external MCP tools are read-only. External MCP write operations are not enabled. Existing Foundry managed API writes remain a separate, explicitly scoped and readback-verified capability.
- **Evidence boundary:** a successful external tool response is a provider-reported result, not independent verification of the real-world outcome. The engine labels this `remote_mcp_result_not_independent_outcome`.

Use the existing Launch page at [/launch](https://mcp.noetfield.com/launch#remote-title) to discover and install a compatible source. Do not copy customer credentials into chat or source control.

## Provider matrix

| Provider | Official remote endpoint / mode | Authentication and restrictions | Foundry compatibility today |
|---|---|---|---|
| **Context7** | `https://mcp.context7.com/mcp` — remote Streamable HTTP | Public metadata discovery is available. Context7 documents a free account with 1,000 API calls per month; OAuth is used for account sign-in, and an API key is available for REST/SDK use and higher limits. | **Best first public test.** Endpoint shape fits. The public metadata pilot discovered two tools; the current acceptance branch adds one bounded `resolve-library-id` workflow invocation. |
| **Firecrawl** | `https://mcp.firecrawl.dev/v2/mcp` — remote Streamable HTTP | Keyless tier exposes three read tools and is rate-limited. OAuth or a Bearer API key unlocks a broader catalog. Never put the API key in the URL. | Endpoint shape fits. Keyless read-only discovery is the lowest-friction next candidate; not yet accepted through Foundry. |
| **GitHub** | `https://api.githubcopilot.com/mcp/readonly` — remote Streamable HTTP | OAuth or a GitHub PAT. GitHub documents a dedicated read-only path; the normal endpoint also supports read-only mode. | Path fits. A Bearer credential can be stored through the existing encrypted BYOK flow. OAuth requires a matching preconfigured Foundry provider; no generic DCR. Not yet executed through Foundry. |
| **Linear** | `https://mcp.linear.app/mcp/readonly` — remote Streamable HTTP | Linear documents OAuth 2.1 with dynamic client registration, Bearer/API-key authentication, and a read-only endpoint or read-only OAuth scope. | Path fits. Existing Bearer credentials or a preconfigured OAuth provider may be used; arbitrary remote DCR is not implemented. Not yet executed through Foundry. |
| **Notion** | `https://mcp.notion.com/mcp` — remote Streamable HTTP | Hosted Streamable HTTP server. OAuth is standard; Business/Enterprise workspace owners can create an MCP token for Bearer authentication. Only workspace members can connect; plan and admin policy affect tools, limits and access. | Remote endpoint shape fits. A Business/Enterprise MCP token can use the existing encrypted Bearer BYOK path; OAuth requires an already configured Foundry provider. No Notion workspace token or OAuth consent has been supplied or tested. |
| **Sentry** | `https://mcp.sentry.dev/mcp/{organizationSlug}/{projectSlug}` — remote Streamable HTTP, scoped by path | Hosted remote server with OAuth. Prefer an organization/project-scoped path; optional experimental query parameters are rejected by the current importer. | Path-scoped endpoint shape fits, but generic OAuth/DCR is not implemented. No provider consent or execution has been verified through Foundry. |
| **Supabase** | `https://mcp.supabase.com/mcp?project_ref=…&read_only=true` — remote Streamable HTTP | Supabase recommends project scoping and supports read-only mode through URL options. Without project scoping, the connection may expose all projects available to the account. | **Not compatible with the current importer as documented.** Foundry rejects URL query strings, so the project-scoped/read-only URL cannot currently be installed. Do not connect the unscoped endpoint as a workaround. Add safe, provider-specific query allowlisting only when a customer requirement justifies it. |
| **Figma** | `https://mcp.figma.com/mcp` — remote Streamable HTTP; a separate desktop server is local | OAuth and Figma account/seat permissions. The current supported-client table does not list Foundry; write-to-canvas requires the remote server and a Full seat. Developers adding a new client are directed to a waitlist. | Foundry is not listed in the current supported-client table. No Foundry approval or partner relationship is claimed; use a supported client until access is confirmed. |
| **Playwright** | Default `stdio` package: `npx @playwright/mcp@latest`. Optional self-hosted HTTP mode via `--port`. | No vendor-hosted shared endpoint. A remote deployment is the customer's own browser-control service and needs TLS, network restrictions, strict allowed-host/origin settings and isolated browser state. | **Not directly compatible by default.** Foundry cannot start local stdio and requires public HTTPS; a customer-hosted, secured Streamable HTTP deployment is a separate, high-trust integration. No hosted Playwright service is implied. |
| **Chrome DevTools MCP** | Official local `stdio` package: `npx chrome-devtools-mcp@1.15.0`; supports Chrome 144+ `--autoConnect` and manual loopback `--browser-url`. | Reuses the developer's active Chrome profile after explicit browser consent. Treat the entire browser profile as high-trust. The Foundry setup pack pins the package and opts out of usage statistics/CrUX while redacting supported network headers. | **Local agent-side integration pack implemented.** It is not a hosted remote endpoint and is not imported into Foundry's remote-only External MCP engine. See [setup and acceptance](CHROME-DEVTOOLS-MCP.md). |

Official provider references:

- [GitHub MCP server](https://github.com/github/github-mcp-server) · [GitHub setup guide](https://docs.github.com/en/copilot/how-tos/copilot-in-your-ide/customize-copilot/extend-copilot-with-tools-and-context/set-up-the-github-mcp-server)
- [Playwright MCP](https://playwright.dev/docs/getting-started-mcp) · [Playwright server configuration](https://github.com/microsoft/playwright-mcp)
- [Context7 MCP](https://github.com/upstash/context7)
- [Supabase MCP](https://supabase.com/docs/guides/ai-tools/mcp)
- [Linear MCP](https://linear.app/docs/mcp)
- [Notion MCP overview](https://developers.notion.com/guides/mcp)
- [Sentry MCP](https://mcp.sentry.dev/)
- [Figma MCP](https://developers.figma.com/docs/figma-mcp-server/)
- [Firecrawl MCP](https://github.com/firecrawl/firecrawl-mcp-server)

## Prioritization

1. **Context7** — public remote read-only developer documentation lookup; lowest-friction real provider acceptance.
2. **Firecrawl** — public keyless search/scrape/parse subset; useful for source discovery, with explicit rate limits.
3. **GitHub and Linear** — high workflow utility, but only after the owner connects the appropriate scoped credentials or existing OAuth provider.
4. **Sentry and Notion** — useful where a customer has a real incident/documentation workflow; Sentry requires OAuth, while Notion can use OAuth or an owner-issued Business/Enterprise MCP Bearer token.
5. **Supabase** — wait for safe project-scoped query support; do not use an unscoped connection to bypass the current limitation.
6. **Figma** — wait for documented client approval/allowlisting.
7. **Playwright** — customer-sponsored only, with a dedicated isolated browser service.

This ranking reflects technical friction and potential workflow utility, **not validated buyer demand**. No provider is silently installed or authorized. The current production database had no saved external-MCP source rows at audit time; discovery metadata alone is not adoption or execution evidence.

## Acceptance language

A provider is described as connected only after authorization succeeds, its selected tool catalog is saved, and an actual permitted invocation returns a persisted receipt. A provider is described as verified only when the real outcome is independently checked. Never convert a 401, 403, unsupported transport, missing OAuth configuration or query-string rejection into a provider defect.
