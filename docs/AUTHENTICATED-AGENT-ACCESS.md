# Foundry authenticated agent access
Remote Streamable HTTP: https://mcp-foundry-web-production.up.railway.app/mcp/foundry

Public discovery: initialize, list tools, call search_servers without credentials. This is the HTTP path reported working with Dot; authenticated Dot compatibility is not established.

The account owner signs into existing Studio, then uses its authenticated session to POST /api/keys:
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

Dot: configure the same HTTPS endpoint. If Dot supports a secure custom Authorization header, supply the scoped credential there, then call get_authenticated_identity. If not, authenticated access is unproven; never paste a credential into conversation.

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
