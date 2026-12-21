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
Use the authenticated endpoint /mcp/authorized (public /mcp/foundry and its existing Bearer clients are unchanged). The protected-resource metadata advertises OAuth authorization-code PKCE S256, dynamic registration for public clients, refresh rotation and revocation. The account owner signs into the existing Foundry account and explicitly approves Builder read/write scopes. OAuth credentials are audience-bound to /mcp/authorized, not arbitrary managed endpoints or Founder OS. Client registration accepts the exact ChatGPT callback paths, Claude's documented `https://claude.ai/api/mcp/auth_callback`, and RFC loopback acceptance callbacks. A registered callback is not proof of a native client connection; verify the real host-originated tools/call and receipt. Native ChatGPT/Dot linking requires an actual user session and is not inferred from SDK conformance. Verify scripts/live-inbound-oauth.mjs on the deployed SHA before claiming protocol acceptance.

## Managed write contract
Owner session POST /api/servers/:id/tools may explicitly register POST/PATCH with scalar body params, fixed same-origin HTTPS write and GET readback URLs, side_effect internal_write or external_write, idempotency required, readback_pointer and exactly one expected_arg or expected_value. No automatic write import or unrestricted URL/header/body forwarding. Private publication requires the existing encrypted, host-pinned upstream credential. Issue explicit managed:invoke plus managed:write:<server_uuid>:<tool_name> grants; legacy unrestricted and general managed keys cannot execute writes. Each operation requires request_id. Durable PostgreSQL claim prevents resending even after restart; changed payload conflicts. Unknown results are not retried automatically. Verified receipt requires successful upstream write and independent GET matching the configured expected value. No arbitrary DELETE or irreversible effects. Native Studio read-only tests cannot trigger writes. Original Foundry server read/edit/publish handlers support explicit per-record studio:server:<read|edit|publish>:<uuid> scoped upstream keys for the isolated external acceptance. Founder OS operations require a separate dedicated project-bound Commission F operator credential; no GitHub OIDC forwarding or Founder token is used.


## Native client invocation evidence and independent receipt readback

Every authenticated MCP tool call on the Foundry directory surface is wrapped at the MCP server boundary and attempts to persist a `mcp_invocation_events` record. A successful response includes a server-generated `server_receipt.trace_id`, the JSON-RPC request ID when available, and `recorded=true` only when the database insert succeeded. The receipt stores the authenticated account/key, OAuth client ID, token resource audience, MCP session ID, server-observed peer `clientInfo.name` and version, tool name, argument/response SHA-256 digests, success and duration; it does not store raw arguments, response bodies, tokens or cookies.

`get_authenticated_identity` now returns the token's resource audience and OAuth client ID, the registered redirect URIs, whether an exact ChatGPT callback is bound to that registration, and the MCP initialize client metadata. The initialize `clientInfo` is peer-supplied metadata, not authentication. Treat `chatgpt_callback_bound` as OAuth registration evidence, not proof of an actual ChatGPT tool call by itself. Corroborate with the ChatGPT host's actual connection record and invocation.

After a tool call, use `get_client_invocation_receipt({trace_id})` to independently read the durable record. The read is owner-scoped and returns only identifiers, metadata, hashes and outcome—not raw inputs or outputs. Correlate `trace_id`, JSON-RPC request ID, OAuth principal/client/resource, timestamps and the response hash. If `recorded=false` or the readback fails, report the invocation as unverified and do not claim durable evidence.
