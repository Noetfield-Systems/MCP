# MCP Foundry

**Build, migrate, repair and operate integrations for AI agents.**

MCP Foundry is an integration-engineering product from Noetfield Systems Inc. It connects existing APIs and remote MCP servers to AI clients, then helps developers construct, test, publish and operate scoped integrations.

- **Production:** https://mcp.noetfield.com
- **Studio & Integration Engineer:** https://mcp.noetfield.com/launch
- **Developer documentation:** https://mcp.noetfield.com/developers
- **MCP Doctor:** https://mcp.noetfield.com/doctor
- **Marketplace:** https://mcp.noetfield.com/marketplace
- **Source:** https://github.com/Noetfield-Systems/MCP

## What works

- **Guided Integration Engineer:** discovers supported OpenAPI sources, selects documented operations, creates a private draft, runs real upstream tests and uses existing publication controls. Model-assisted operation selection is available; autonomous end-to-end remediation is not yet claimed.
- **API-to-MCP:** imports supported OpenAPI JSON/YAML and GET operations. Nested request schemas, arrays, bounded local references and declared dynamic path parameters are supported within documented limits.
- **Managed writes:** private, explicitly authorized POST, PUT, PATCH and DELETE operations are supported where a definition has an operation-specific grant, bounded request policy and appropriate positive readback. This is not arbitrary public write access.
- **External MCP:** imports compatible remote Streamable HTTP servers, negotiates protocol, inspects tools and supports selected read-annotated tools through owner-scoped Bearer or configured OAuth credentials. Imported sources can be used by existing Chat, Agents and Workflows. A successful controlled Foundry-to-Foundry production journey is not a blanket certification of third-party providers.
- **OAuth:** inbound MCP-client OAuth and outbound provider OAuth are separate. Generic outbound provider configuration is implemented; consent and actual execution must still be verified for each provider and account.
- **Agents and durable workflows:** use the existing Native AI, Provider Gateway and persistent Workflow Engine. Execution records are evidence of the specific run, not proof of customer adoption.
- **Doctor and Integration Passport:** inspect published definitions, recorded execution evidence, protocol metadata and supported external MCP catalogs. These reports are not security certifications, uptime SLAs or endorsements.
- **Foundry Apps:** includes a guided Country Intelligence application template using an existing World Bank integration and persistent workflow. Foundry is not yet a general-purpose replacement for Lovable, Replit, Bolt or v0.

## Try a real integration

1. Open [Studio](https://mcp.noetfield.com/#studio) and create an account.
2. Start with a documented public API or one of the available source templates.
3. Review the selected operations and their schemas.
4. Run the real upstream test and inspect the result.
5. Publish only the intended endpoint and connect a compatible MCP client.

The public directory endpoint is `https://mcp.noetfield.com/mcp/foundry`. The authenticated Builder requires an account and scoped credentials. Public discovery does not grant write authority.

## Execution boundaries

- Public OpenAPI import is limited to supported schema constructs and operations. Unsupported remote or recursive references and unsupported constraints are not silently weakened.
- Managed writes are private and operation-scoped. A tool's presence or an MCP read-only annotation does not itself grant authorization.
- External MCP import currently dispatches only selected compatible read-annotated tools. Remote tool annotations are provider claims; customer authorization is still required.
- Provider credentials are isolated and encrypted where supported. A configured OAuth provider is not automatically a connected customer account.
- Current Organizations support owners, editors, viewers, invitations and explicitly shared assets. Full enterprise SSO, organization-wide billing and comprehensive centralized governance are not claimed.
- Native Cloudflare production cutover is outstanding; the currently serving production origin must remain in place until the existing CF349 cutover is verified.
- Production test results apply to the exact tested revision and journey. CI success alone does not prove every live route, third-party provider or named AI host works.

## Commercial services

The current commercial model includes fixed-scope, human-delivered engineering services:

- **Public API Quickstart — CA$199 one-time:** one supported public HTTPS API, up to three read-only GET tools, one real upstream execution test and a basic client handoff. This is a service, not a subscription.
- **Agent Launch — from CA$799:** individually scoped proposal for larger or more involved integrations. It is not a universal fixed-price checkout.
- Pro recurring subscription checkout is not currently enabled.

A published offer or checkout link is not proof of a paid order. No customer reference, revenue, SLA or partner approval is implied by repository activity or test receipts.

## Registry and releases

The current canonical remote manifest is [`server.json`](server.json), with Registry version **0.2.0**:

- [Official MCP Registry v0.2.0](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.Noetfield-Systems%2Fmcp-foundry/versions/0.2.0)
- [Live manifest](https://mcp.noetfield.com/server.json)
- [Well-known server discovery](https://mcp.noetfield.com/.well-known/mcp/server.json)

The earlier v0.1.0 release remains a historical release. A GitHub manifest or passing CI run is not, by itself, proof of current Registry publication or customer usage.

The public [MCP inspection pilot](public/research/mcp-inspection-pilot-2026-12-08.json) records a small, reproducible metadata sample. It does not measure task completion, billed savings, market share or vendor superiority.

## Local development

Requirements: Node.js 22 and PostgreSQL.

```sh
cp .env.example .env
npm install
npm run check
npm test
DATABASE_URL='postgresql://...' PORT=3000 npm start
```

The backend does not silently substitute an in-memory customer database. Secrets belong in the deployment environment, never in Git.

## Historical execution references

These are source archives from the earlier GA program, not a list of current launch blockers:
- [Historical 100-action execution ledger](docs/GA-100-EXECUTION-LEDGER.md)
- [Historical release execution plan](docs/GA-RELEASE-EXECUTION-2026-11-18.md)
- [Production incident #47](https://github.com/Noetfield-Systems/MCP/issues/47) — retain for incident history and regression context.

## Architecture and operations

- [Architecture](docs/ARCHITECTURE.md)
- [Deployment](docs/DEPLOY.md)
- [Commercial delivery and payment evidence](docs/COMMERCIAL-LAUNCH.md)
- [Recovery and operations](docs/RECOVERY-AND-GA-OPERATIONS.md)
- [Privacy notice](https://mcp.noetfield.com/privacy)

Foundry owns its customer, integration, hosting and commercial boundaries. Other Noetfield ventures remain separate systems and data owners.
