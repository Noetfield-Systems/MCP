# MCP Foundry

**We build, migrate, repair and optimize integrations for AI agents—with measurable execution evidence.**

MCP Foundry is Noetfield Systems' integration engineering platform. It combines guided source discovery, controlled MCP/API execution, durable workflows, diagnostics and revision-bound evidence with scoped human engineering for customer-specific migration, repair, optimization and maintenance.

- **Foundry Integrations** — guided API and remote MCP discovery, tool selection, testing, publishing and maintenance.
- **Foundry Agents** — persistent agent configurations using existing Native AI, authorized provider connections and workflows.
- **Foundry Apps** — a P2 direction. One guided Country Intelligence application template exists; Foundry is not a general-purpose Replit/Lovable replacement.

[Open Foundry](https://mcp.noetfield.com) · [Start an integration](https://mcp.noetfield.com/launch) · [Request engineering](https://mcp.noetfield.com/#implementation) · [Developer documentation](https://mcp.noetfield.com/developers)

## What is implemented

### Public MCP directory

- Remote Streamable HTTP endpoint: `https://mcp.noetfield.com/mcp/foundry`
- Official MCP Registry identity: `io.github.Noetfield-Systems/mcp-foundry`, version **0.2.0**.
- Anonymous tools provide public discovery, catalog inspection, planning and source-readiness information.
- Public catalog inspection does not test upstream health or execute the tools it lists.

[Official Registry v0.2.0](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.Noetfield-Systems%2Fmcp-foundry/versions/0.2.0) · [Canonical manifest](server.json)

### Authenticated Builder

- OAuth-protected remote resource: `https://mcp.noetfield.com/mcp/authorized`.
- Existing authorization-code flow uses PKCE and dynamic client registration, with registered callback restrictions.
- Owner-scoped Builder operations use grants such as `builder:read` and `builder:write`; private managed invocation requires `managed:invoke`.
- Compatible standalone clients can use scoped Foundry Bearer keys on the public endpoint.
- The guided Studio/Test Lab supports draft creation, GET definitions, supported OpenAPI GET imports, upstream GET tests and immutable publication. The exact MCP tool set depends on whether the client uses the public endpoint with a scoped Bearer key or the OAuth-protected Directory resource.
- Configuration inspection is not an upstream test. Publishing a definition is not proof of customer use.

### External MCP connections

The existing External MCP engine is available through [Launch](https://mcp.noetfield.com/launch#remote-title), Foundry Chat and native Workflows.

Current boundaries:

- Remote HTTPS Streamable HTTP only; no local `stdio` process launch or SSE fallback.
- Authentication modes: public/no-auth, encrypted owner-supplied Bearer credential, or an already configured and connected outbound OAuth provider.
- No generic remote MCP OAuth/DCR onboarding, arbitrary custom headers or URL query parameters.
- Up to 100 tools can be inspected; at most 20 selected tools can be imported per source.
- Only provider-annotated read-only tools are eligible. An annotation is not authorization; the owner must select the exact operations.
- External MCP writes are not enabled. Existing Foundry managed API writes are a separate, scoped and readback-verified mechanism.
- Contract fingerprints are checked before invocation. A changed source contract is rejected.
- A provider-reported tool result is not independent verification of the real-world outcome.

See the [official provider compatibility matrix](docs/OFFICIAL-MCP-CONNECTIVITY.md) before attempting to connect GitHub, Playwright, Context7, Supabase, Linear, Notion, Sentry, Figma or Firecrawl. A documented vendor endpoint is not proof that Foundry has connected or accepted it.

### Verification and maintenance

- **MCP Doctor** inspects public definitions, protocol and recorded operational signals.
- **Verification Lab** runs authorized checks and records revision-bound observations.
- **Integration Passport** presents source, contract and execution evidence with freshness/limitations.
- These mechanisms are engineering evidence, not neutral third-party certification or a security audit.
- **Tool Economics** is a measurement methodology. No universal token savings, reliability improvement or competitive moat is claimed without a comparable experiment.

### Organizations

Existing organization primitives support owner/editor/viewer roles, invitations and shared project/agent/workflow assets. Organization-level billing and enterprise identity are not currently offered. The presence of these primitives is not evidence of organizational adoption.

## Product boundaries

- The Integration Engineer is currently **guided**. Fully autonomous discovery-to-repair-to-publication delivery has not been established as a general production capability.
- OpenAPI import is limited to supported GET operations. Managed writes use a separate fixed-target policy, scoped credentials and independent readback.
- Imported external MCP tools are read-only; arbitrary remote MCP writes are not supported.
- Foundry Apps is a P2 roadmap capability, not a general-purpose application builder.
- A connected provider, public listing, generated plan or successful test fixture is not a paying customer.

## Commercial engineering

The immediate commercial service is scoped integration engineering: migration, repair, OAuth/API implementation, tool optimization, reliability work and ongoing maintenance. Human-delivered work is described as such; delivery evidence is provided where the engagement supports it.

[Request a scoped assessment](https://mcp.noetfield.com/#implementation) · [Existing offers and checkout](https://mcp.noetfield.com/) · [Work with Noetfield](https://mcp.noetfield.com/collaborate)

## Release channels

The official MCP Registry and OpenAI distribution package are separate release channels:

- **MCP Registry:** `server.json`, version **0.2.0**.
- **OpenAI package:** `distribution/chatgpt/package/`, version **0.2.5**.

Both existing artifacts are preserved. Updating application code or website copy does not automatically publish a new Registry version or modify/resubmit the OpenAI package. See [release-channel policy](docs/RELEASE-CHANNELS.md).

## Architecture and operating guides

- [Current P0 — first paid Integration Engineering delivery](docs/CURRENT-P0-EXECUTION.md) — the only active commercial execution brief.
- [Long-range 100-priority backlog (not current execution)](docs/GA-100-EXECUTION-LEDGER.md)
- [GA release execution roadmap](docs/GA-RELEASE-EXECUTION-2026-11-18.md)
- [System architecture](docs/ARCHITECTURE.md)
- [OAuth connections](docs/OAUTH-CONNECTIONS.md)
- [MCP Apps](docs/MCP-APPS.md)
- [Chrome DevTools MCP — local live browser-session debugging](docs/CHROME-DEVTOOLS-MCP.md)
- [Official MCP provider compatibility](docs/OFFICIAL-MCP-CONNECTIVITY.md)
- [Public catalog and TDQS reconciliation](docs/TDQS-CATALOG-RECONCILIATION.md)
- [Host compatibility and acceptance](docs/HOST-COMPATIBILITY-ACCEPTANCE.md)
- [Recovery and GA operations](docs/RECOVERY-AND-GA-OPERATIONS.md)
- [Release channels](docs/RELEASE-CHANNELS.md)

## Local development

Requirements: Node.js 22 or newer and the environment variables required by the selected service adapters.

```bash
npm install
npm test
npm run check
npm run chrome:devtools-config
npm run chrome:devtools-e2e
npm run dev
```

`npm run chrome:devtools-config` prints a local coding-agent configuration for Chrome DevTools MCP (Chrome 144+ auto-connect by default). `npm run chrome:devtools-e2e` exercises the pinned upstream server against an isolated browser. The live-session consent flow is deliberately manual; see [the Chrome DevTools MCP guide](docs/CHROME-DEVTOOLS-MCP.md).

`npm run dev` starts the application server in watch mode. Production data migrations and deployment are separate operator actions; do not run production cutover scripts against a live database as a local development shortcut.

## Repository and product

- Product: [mcp.noetfield.com](https://mcp.noetfield.com)
- Company: [Noetfield Systems](https://noetfield.com)
- Source: [Noetfield-Systems/MCP](https://github.com/Noetfield-Systems/MCP)
- Public MCP endpoint: `https://mcp.noetfield.com/mcp/foundry`
- Authenticated OAuth resource: `https://mcp.noetfield.com/mcp/authorized`


## Universal access boundary
See [NCSP access boundary and credential contract](docs/NCSP-ACCESS-BOUNDARY.md) and the [normative Integration Standards doc 35](https://github.com/Noetfield-Systems/INTEGRATION-STANDARDS/blob/main/docs/35-UNIVERSAL-ACCESS-AND-CAPABILITY-ARCHITECTURE.md). Foundry owns MCP authentication, tool selection and provider adapters; NCSP owns credential custody/grants after commissioning; Runway owns job execution. Existing Foundry authentication is not proof of NCSP integration.
