# Foundry authenticated agent access
Remote Streamable HTTP: https://mcp-foundry-web-production.up.railway.app/mcp/foundry

Public discovery: initialize, list tools, call search_servers without credentials. This is the HTTP path reported working with Dot; authenticated Dot compatibility is not established.

The account owner signs into Studio → API keys, chooses the minimum permissions and 1, 7 or 30 days, and selects Generate scoped key. The default is Builder read and test. Programmatic installation uses the same authenticated session to POST /api/keys:
```json
{"label":"External agent","scopes":["builder:read","builder:write","managed:invoke"],"expires_in_seconds":86400}
```
The response returns the secret once. Store it in secure client credential configuration, never a prompt, public manifest, repository or query string. Existing Studio key listing and DELETE /api/keys/:id support revocation. Explicit scoped grants default to seven days, maximum 30 days. Legacy keys remain compatible. No operator token is needed.

- builder:read: list own servers, test own upstream GET, observe usage.
- builder:write: create draft, add/import GET tools, publish owned server.
- managed:invoke: invoke published managed endpoints; private endpoints still require ownership.
- judgeme:invoke: separate existing Judge.me endpoint; merchant authorization independent.
- get_authenticated_identity: account ID, key ID, scope and expiry, never secret.

Supply Authorization: Bearer <key> on every HTTP request. Missing key permits public discovery only; invalid, revoked or expired keys return 401. Insufficient managed scope returns 403. Builder discovery exposes only granted operations; duplicate slug/tool requests cannot create additional records. The reversible write is a Foundry draft/publish, not an upstream write.

Dot: the public HTTPS connection remains supported by the previously demonstrated discovery path. For shared ChatGPT plugins, OpenAI documents that custom API keys are not supported ([authentication requirements](https://developers.openai.com/plugins/build/auth)); dots share existing plugin permissions ([Dots FAQ](https://help.openai.com/en/articles/20001529-dots-privacy-security-and-safety-faqs)). Inbound OAuth authorization and actual owner consent through the external client are required for that authenticated path. Foundry's existing GitHub OAuth is outbound upstream authorization, not inbound MCP authentication. Do not paste a credential into conversation. An independently authorized HTTP SDK client remains the verified authenticated path.

Official Node SDK client (not a claim of native Dot/Cursor compatibility):
```js
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
const c=new Client({name:'authorized-agent',version:'1.0.0'},{versionNegotiation:{mode:'auto'}});
await c.connect(new StreamableHTTPClientTransport(new URL('https://mcp-foundry-web-production.up.railway.app/mcp/foundry'),{requestInit:{headers:{Authorization:'Bearer '+process.env.FOUNDRY_API_KEY}}}));
console.log(await c.listTools());
console.log(await c.callTool({name:'get_authenticated_identity',arguments:{}}));
await c.close();
```
Install npm install @modelcontextprotocol/client@^2.4.0. Existing production acceptance runs scripts/live-scoped-agent.mjs against the deployed SHA. Inspect actual Actions receipts before asserting live success. Upstream GitHub OAuth is separate; no MCP OAuth authorization server is introduced.

## Inbound OAuth client connection
Use the authenticated endpoint /mcp/authorized (public /mcp/foundry and its existing Bearer clients are unchanged). The protected-resource metadata advertises OAuth authorization-code PKCE S256, dynamic registration for public clients, refresh rotation and revocation. The account owner signs into the existing Foundry account and explicitly approves Builder read/write scopes. OAuth credentials are audience-bound to /mcp/authorized, not arbitrary managed endpoints or Founder OS. Client registration accepts the exact ChatGPT callback paths and RFC loopback acceptance callback. Native ChatGPT/Dot linking requires an actual user session and is not inferred from SDK conformance. Verify scripts/live-inbound-oauth.mjs on the deployed SHA before claiming protocol acceptance.

## Managed write contract
Owner session POST /api/servers/:id/tools may explicitly register POST/PATCH with scalar body params, fixed same-origin HTTPS write and GET readback URLs, side_effect internal_write or external_write, idempotency required, readback_pointer and exactly one expected_arg or expected_value. No automatic write import or unrestricted URL/header/body forwarding. Private publication requires the existing encrypted, host-pinned upstream credential. Issue explicit managed:invoke plus managed:write:<server_uuid>:<tool_name> grants; legacy unrestricted and general managed keys cannot execute writes. Each operation requires request_id. Durable PostgreSQL claim prevents resending even after restart; changed payload conflicts. Unknown results are not retried automatically. Verified receipt requires successful upstream write and independent GET matching the configured expected value. No arbitrary DELETE or irreversible effects. Native Studio read-only tests cannot trigger writes. Original Foundry server read/edit/publish handlers support explicit per-record studio:server:<read|edit|publish>:<uuid> scoped upstream keys for the isolated external acceptance. Founder OS operations require a separate dedicated project-bound Commission F operator credential; no GitHub OIDC forwarding or Founder token is used.


## Model API and account context

The OpenAI-compatible BYOK model API is available at `https://mcp.noetfield.com/v1`. API keys must carry the explicit `model:invoke` scope. The Studio key presets are:

- **Model API only** — `model:invoke`
- **Developer access** — `builder:read`, `managed:invoke`, `model:invoke`; no `builder:write`

The model API uses only provider credentials that the same account has connected in Foundry Chat. It does not accept arbitrary upstream URLs. See [Developer API](DEVELOPER-API.md) for model identifiers, request formats, streaming and usage reporting.

The native Foundry MCP endpoint also exposes owner-scoped context tools under `builder:read`: `list_workspace_projects`, `search_workspace_knowledge`, `read_workspace_document`, and `get_workspace_context`.

Under `managed:invoke`, the endpoint exposes `list_connected_mcp_sources`, `list_connected_mcp_tools`, and `invoke_connected_mcp_read_tool`. Only external tools explicitly selected as read-only are available, and their live contract is revalidated before invocation. The returned remote response is not independent outcome verification.
