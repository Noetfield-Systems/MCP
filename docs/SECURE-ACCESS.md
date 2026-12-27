# Secure Access for FounderOS and AETHER

Foundry owns the credential, the target endpoint, operation authorization, and the execution receipt. The consuming runtime owns its project-to-connection mapping and passes only the connection UUID, approved operation, and nonsecret arguments to the broker. Map one project operation to one separate expiring agent key. Use separate Foundry accounts wherever an account-level ownership boundary is required. Foundry currently enforces account and connection ownership. An arbitrary FounderOS or AETHER project ID cannot grant access.

## HTTP contract

Base URL is the operator-configured Foundry HTTPS origin. Hardcode or allowlist this origin in the host. Use the [trusted connection form](/launch#external-mcp) for a bearer credential and [provider consent](/oauth) for OAuth. Owner operations use the existing Foundry browser session and same-origin protection. Agent operations use an existing Foundry API key held by the trusted host or connector runtime.

| Operation | Request | Evidence |
| --- | --- | --- |
| `RequestSecureInput` | Present the fixed `/launch#external-mcp` link to the human. For existing OAuth providers, also offer `/oauth`. | User completes the form in Foundry. The host pairs the saved source UUID afterward from its existing trusted configuration. |
| `ValidateConnection` | Owner `POST /api/external-mcp` with `name`, `endpoint`, `auth_kind`, and the relevant credential or provider. Omit `selected_tools`. | Successful MCP negotiation and a catalog fingerprint. No selected tool has run. |
| `RegisterConnection` | Same owner endpoint with `selected_tools` and `expected_contract` from validation. | `201` returns the opaque `source` in `external:<uuid>` form and the selected tool names. |
| `RequestCredentialAccess` | Owner `POST /api/keys` with a single scope `external:read:<uuid>:<tool>` and optional integer `expires_in_seconds`. | Foundry validates ownership and selection before minting an agent key. Lifetime defaults to 3,600 seconds, maximum 86,400. Keep the one-time key response in the trusted host. |
| `GetConnectionStatus` | Agent `GET /api/external-mcp/<uuid>/operations/<tool>`. | Registration status and current source revision. Presence does not establish provider availability. |
| `ExecuteAuthorizedOperation` | Agent `POST` to the operation URL with `{"arguments":{...}}`. | Durable receipt with observed provider status. The response omits tool output, including any echoed credential. |
| `GetExecutionReceipt` | Agent `GET` to the operation URL plus `/receipts/<receipt-id>`. | Same persisted receipt, accessible using the originating active grant. A receipt is Foundry's observation of a provider response. |
| `ReplaceConnectionCredential` | Owner `PATCH /api/external-mcp/<uuid>/credential` with `api_key` and the current `credential_version` from owner inventory. | The credential must negotiate MCP and expose the approved contracts. One concurrent replacement wins. |
| `RevokeConnection` | Owner `DELETE /api/external-mcp/<uuid>`. For OAuth consent revocation, also use `/oauth`. | Deletes the active connection and ciphertext and records a revocation event. Calls that the provider has already accepted may finish. |
| `RequestHumanAuthentication` and `ResumeAuthorizedExecution` | Deferred to the existing native browser host and its approval boundary. | No Foundry endpoint for these operations in this slice. |

The typed messages are in [secure-access.d.ts](./secure-access.d.ts). On `401` the host can request a replacement agent grant, on `403` it should stop and check the operator's grant, and on `404` it should check its connection mapping. A `502` response can carry a receipt with state `provider_error` or `outcome_unknown`. Avoid automatically retrying an uncertain operation. The provider supplies the read-only annotation. Approve operations only after checking the provider and the tool's actual behavior.

## Security boundaries

- Foundry encrypts bearer credentials using its existing AES-256-GCM implementation and the existing `FOUNDRY_UPSTREAM_ENCRYPTION_KEY` runtime secret. PostgreSQL holds the ciphertext. Foundry's OAuth flow, token storage and refresh remain the existing provider paths.
- Credentials are injected only into the registered HTTPS MCP endpoint by the existing DNS-pinned transport. It declines redirects. Foundry checks the approved catalog contract and reloads the source before tool dispatch. It rechecks the agent key after the remote session opens.
- Receipts and lifecycle events contain account, source and key IDs, revision, operation, status and timestamps. They exclude request bodies, provider data and secret values. System failure after receipt creation may leave a `started` receipt with an unknown outcome.
- Active-store deletion and credential replacement do not establish erasure from database backups or revoke a bearer token at the provider. Provider-side revocation, backup retention and in-flight operations must be considered separately.
- The edge policy follows `FOUNDER-CLOUDFLARE-PRIMARY-2026-12-12`. The existing runtime and secret binding are sufficient for this slice. Cloudflare Secrets Store can hold static runtime secrets, and its account write access is unnecessary for routine tenant credential changes.

## Qualification scope

The disposable PostgreSQL test covers HTTP registration and encrypted persistence, repeated use, rotation, revocation, exact tool grants, cross-account denial, grant revocation before dispatch and receipt readback. Its remote provider is a fixture. Live OAuth refresh, GitHub/Railway/Cloudflare adapters, project identity federation, environment injection, browser state and MFA, and the actual FounderOS/AETHER client paths require their own end-to-end acceptance.
