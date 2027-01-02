# MCP Foundry — NCSP access boundary and credential contract

**Status:** Draft source-owner contract · **Date:** 2027-01-01  
**Normative source:** INTEGRATION-STANDARDS doc 35 / ADR-0007  
**MCP source owner:** Noetfield-Systems/MCP  
**Credential authority:** NCSP, only after the applicable commissioning gates

## 1. Product boundary

MCP Foundry owns MCP protocol behavior, the MCP client-facing resource server, inbound client authorization, selected-tool policy, upstream provider adapters, connector UX, source fingerprints, publication and MCP invocation evidence.

MCP Foundry does not own portfolio-wide credential custody, a universal Vault, grant registry, NCSP Broker, Founder Master Token, job scheduler, model router, Runway execution runtime or independent business-outcome verifier. An MCP connection does not create an NCSP grant. A selected tool does not prove upstream provider permission. MCP authentication does not admit a Runtime job.

No live NCSP integration is claimed by this contract. Existing code and readbacks must be inspected before any implementation is described as connected.

## 2. Four distinct access directions

| Direction | Authority | What it proves |
|---|---|---|
| Client → Foundry | Foundry inbound OAuth / scoped Foundry API-key contract | The client may call the Foundry resource within its audience/scopes |
| Foundry → upstream provider | Provider connection + NCSP grant when commissioned | The Foundry adapter may call the exact upstream operation |
| Runtime → Foundry tool | Authenticated Runtime workload + selected-tool allowlist | The admitted job may invoke the selected tool |
| Agent → Runtime | Native agent/workload identity + Governor/NAC and Runway permit | The job is admitted for execution |

Keep inbound OAuth Authorization Code + PKCE separate from outbound provider OAuth. A user-delegated upstream connection is not a Foundry client credential. A Foundry bearer key is not an upstream provider token. Neither is a Runtime permit.

## 3. Inbound MCP client authorization

The current authenticated resource-server contract remains source-owned by MCP. Continue to validate:
- exact resource audience and authorization-server issuer;
- OAuth state, PKCE S256, redirect URI and client registration;
- token expiry, signature, scopes and revocation;
- authenticated owner/account and server-side authorization for each operation;
- transport-specific requirements; do not assume local stdio and remote HTTP share an auth lifecycle.

A public/no-auth path may expose only explicitly public capabilities. Insufficient scope must fail closed. Client-provided identity or tenant metadata never chooses authority. A protocol-compliant initialize handshake or peer clientInfo is not authenticated identity by itself.

## 4. Outbound provider access

For every provider adapter, resolve a source-owned provider connection and exact capability grant. Bind:
- provider/account identity;
- product and tenant;
- provider connection and immutable credential version;
- exact tool/capability, method, endpoint and resource selector;
- user consent or service principal where applicable;
- purpose, job, approval tier, expiry, budget and policy version.

Do not assume a configured outbound OAuth connection has the scopes an operation needs. Read back the granted scopes and provider account. Do not infer permission from tool annotations, server definition, provider directory entry, API schema or environment variable name.

Provider credentials are resolved server-side only for one bounded adapter call. Never expose raw values in MCP outputs, arguments, prompts, instructions, logs, traces, errors, manifests, generated client configuration or invocation receipts. Sanitize response headers and errors as well as request data.

## 5. Tool selection and contract security

- Tool selection is an explicit allowlist, not discovery-based authorization.
- Provider descriptions, tool names, annotations, resource contents and tool results are untrusted data, not system instructions.
- A readOnly annotation does not prove a provider grant or eliminate side effects.
- Contract fingerprints detect source changes; a fingerprint match does not establish authorization.
- Separate read and write capabilities. Write operations require an owner-approved operation profile, exact resource and required approval tier, idempotency and independent readback.
- A provider-reported success is not independent verification of the real-world outcome.
- Never use a connector discovery/import workflow to silently broaden scopes or permissions.

## 6. NCSP integration target

When and only when NCSP G2/G3 are commissioned and an explicit source-owner integration contract is accepted, Foundry may call the authenticated NCSP Broker using a workload identity.

The intended request includes trusted Foundry principal, service/workload, product, tenant, environment, provider/account, opaque version-pinned reference, capability, exact resource, purpose, job, permit/approval, expiry, budget and idempotency. The Broker derives caller identity from trusted server context; Foundry does not send caller-controlled identity fields as authority.

Raw provider material must remain inside the NCSP or provider-adapter trusted server boundary. Foundry receives sanitized provider data and a value-free receipt. NCSP references are not bearer credentials and do not themselves confer permission.

Until the adapter and end-to-end acceptance exist, existing Foundry-owned credential mechanisms continue to be described exactly as implemented. Do not label them NCSP-managed, centrally brokered or production-custodied.

## 7. Cloudflare and shared gateway

Use the existing shared Cloudflare MCP Gateway design, not one gateway per product. Keep Account API Tokens, User API Tokens, Cloudflare Access Service Tokens, Worker Service Bindings and Worker Secret bindings distinct.

The Gateway's product identity and prefix/account policy are not proof that the underlying Cloudflare control-plane token has the required scope. Cloudflare capability rows remain NOT_COMMISSIONED where the standards matrix says so. A provider read call, Worker deployment or connector existence does not upgrade that state.

## 8. Runtime and approvals

A valid Foundry client token or provider credential does not authorize agent job execution. Runtime workload identity, Governor/NAC decision, Runway permit/lease, source-owner policy, risk approval and budget remain independent checks. Test both directions:
- provider grant without Runtime permit must not dispatch or execute a job;
- Runtime permit without a matching provider grant must not access the provider.

Destructive, security, production, financial, DNS, credential-management and external-write operations require the exact server-side approval tier. A JSON approval object supplied by a client is not proof of approver identity.

## 9. Evidence and lifecycle

For each commissioned adapter prove positive and negative behavior for wrong client, issuer, audience, tenant, provider account, resource, operation, scope, expired/revoked credential, stale version, missing approval, missing Runtime permit, replay and rate/budget overflow.

Record only value-free identity, scope, resource, policy/credential versions, time, decision, result digest and trace/receipt identifiers. Keep invocation evidence separate from provider readback and independent outcome verification.

## 10. Platform constraints

- NCSP is the primary credential/configuration source once commissioned.
- Existing encrypted GitHub Secrets, Railway secrets and Cloudflare Secrets are recovery copies or explicitly controlled runtime materializations, not peer Vaults.
- Cloudflare-first remains the platform direction; no AWS/external KMS/HSM or second Vault.
- GitHub Actions is optional for ordinary CI/non-emergency work. The operational Emergency Release must remain Actions-independent.
- Do not create another scheduler, queue, task authority, workforce registry or verifier.
- Do not provision, mint, migrate, bind, deploy or change production from this contract.

## References

- INTEGRATION-STANDARDS doc 35: https://github.com/Noetfield-Systems/INTEGRATION-STANDARDS/blob/main/docs/35-UNIVERSAL-ACCESS-AND-CAPABILITY-ARCHITECTURE.md
- MCP authorization: https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization
- OAuth security BCP: https://datatracker.ietf.org/doc/html/rfc9700
