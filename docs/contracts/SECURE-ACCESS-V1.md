# Secure Access API v1

Base path `/api/secure-access/v1` on the operator-configured Foundry HTTPS origin. This is the versioned contract for the governed external MCP path. The [existing connection API](../SECURE-ACCESS.md) remains available. The [JSON Schema](./secure-access-v1.schema.json), [TypeScript messages](./secure-access-v1.d.ts), and [localhost fixture](../../scripts/mock-secure-access-v1.mjs) are the integration references.

| Caller | Endpoint | Behavior |
| --- | --- | --- |
| Operator session | `POST /grants` | Issue one short-lived workload key for one owned project, workload, connection, and selected operation. Keep the one-time response in the trusted host. |
| Trusted workload | `POST /approvals` | Submit a caller-generated request UUID, workflow UUID, and nonsecret arguments. Repeating the same request and binding returns the existing approval. A changed binding returns `409`. |
| Trusted workload | `GET /approvals/:id` | Read the originating workload's approval status. |
| Operator session | `GET /review` | List the owner's pending approval bindings. Compare the binding digest with the trusted workflow view before approving. |
| Operator session | `POST /review/:id` | Approve or deny the exact binding before expiry. |
| Trusted workload | `POST /approvals/:id/execute` | Consume approval atomically and dispatch the registered operation. Arguments must match the approved digest. Repeat requests receive the prior outcome or an unresolved audit ID. |
| Trusted workload | `GET /approvals/:id/execution` | Read the signed receipt or a durable unresolved audit ID after restart. |
| Verifier | `GET /verification-key` | Get the active key's DER SPKI as base64url and its SHA-256 key identifier. Pin that key ID via trusted configuration. |

Run `node scripts/mock-secure-access-v1.mjs` to get a localhost-only fixture and its demo references. The mock handles only synthetic data. Its state and signing key are ephemeral and it makes no connector calls.

Workload keys are audience-bound to this API and authenticate only to the trusted Foundry host. Connection secrets, workload keys, session cookies, and OAuth tokens stay in credential-entry forms or trusted runtimes. A request UUID identifies a record and grants no access. There is no bearer approval token. Review requires the owner's authenticated session. The human review link is `/launch#secure-access-review`. The agent can receive the review URL and a status. The ledger stores digests of arguments, and the broker returns bounded structured status and receipts. Use only nonsecret arguments in the request and resubmit them from the owning workflow after restart.

A receipt signs the UTF-8 canonical JSON of its `receipt` field using Ed25519. Canonical JSON uses JavaScript JSON encoding for scalar values, sorts object keys in JavaScript code-unit order, and preserves array order without whitespace. The response contains a base64url signature. The binding digest uses the same canonical encoding. Retain old pinned public keys for historical verification through signing-key rotation. `authenticated_mcp_response` means Foundry observed an authenticated MCP tool result for the approved contract. Provider state changes and independently verified business outcomes require a separate downstream verifier.

An approval is single-use and has bounded expiry. When a worker restarts before consumption, its persisted approval can still be used within its original lifetime. When a worker restarts after consumption and before a verified result is persisted, replay returns `outcome_unknown` with the same audit ID. Reconcile that outcome through the owning workflow.

## Reuse and path ownership

| Path | Source owner | Shared boundary |
| --- | --- | --- |
| Trusted entry and provider consent | MCP Foundry `/launch#external-mcp` and `/oauth` | Session, dynamic connection registry, encrypted bearer storage and OAuth refresh |
| Workload identity and grants | MCP Foundry accounts, API key authentication, and owned project registry | Scoped Foundry credentials and owner-scoped project references |
| Approval and receipts | MCP Foundry secure-access module and existing PostgreSQL | Durable approval, atomic consumption, audit and signed receipt |
| MCP transport | MCP Foundry external MCP adapter | Exact approved endpoint, pinned egress, selected operation and catalog checks |
| Voice and executive views | AETHER and FounderOS | Workspace identity admission, workflow IDs, trusted execution, approval link and sanitized status |
| Native browser sessions | Browser Explorer / existing host | Browser login, session isolation and human authentication. The API governs the associated operation approval only. |
| AI Coding App and Agent Harness | Existing owner repos and runtimes | Workflow admission and project mapping. Each workload uses its own Foundry grant. |
| Deployment and key binding | Existing Foundry Cloudflare edge/container | HTTPS, existing release path and dedicated runtime signing key |

Provision `FOUNDRY_SECURE_ACCESS_SIGNING_KEY` through the existing Cloudflare runtime secret mechanism with a dedicated Ed25519 private key in base64url PKCS#8 DER. The governed grant endpoint and new execution fail closed when the signing key is unavailable. Issue and revoke workload keys through the owner session. Existing `DELETE /api/keys/:id` revokes a workload grant. A renewed grant must carry the same owner, project, workload, source, and operation to recover an existing approval.


## Runtime verification and recovery

The [trusted host client](./secure-access-client.mjs) pins the Foundry origin and accepted signing key IDs. The [Python receipt verifier](./verify_secure_access_v1.py) independently checks the same receipt and argument digest using Ed25519 and RFC 8785 canonical serialization. Invoke the verifier inside the trusted runtime with the expected workflow and grant binding. It returns a verified observation or a fixed failure. The caller owns the workflow ID and the expected binding. Never infer the expected binding from an unverified receipt.

For cross-runtime digests, use finite JSON numbers, safe integer-valued numbers, well-formed Unicode, and up to 48 levels of nesting. The broker rejects outside-domain values. Validate the shared vectors with `node scripts/verify-secure-access-cross-runtime.mjs` after installing Python `rfc8785==0.1.4` and `cryptography==50.0.0`.

Use `GET /verification-key/<key-id>` to recover a retained verification key. Before an authorized signing-key change, distribute the new public key ID through trusted workload configuration. Place only previous public Ed25519 SPKI values in the JSON array `FOUNDRY_SECURE_ACCESS_RETIRED_PUBLIC_KEYS`. Switch the dedicated active private key through the existing Cloudflare secret binding. Receipts remain independently verifiable with the pinned historical public key. Never preserve retired private keys in the runtime.

Provision a stable deployment UUID in `FOUNDRY_SECURE_ACCESS_EPOCH`. The v1 grant and execution endpoints require this value in production. After restoring a database backup, keep the recovered runtime isolated, configure a **new** deployment UUID before enabling ingress, and reissue grants and approvals. Restored grants and approvals from the prior epoch cannot dispatch. Preserve signed receipts outside the restored database when required for audit. Configure retention and verified deletion for the actual database, replicas, exports, and backups in its management plane. The epoch test establishes stale authorization denial. It does not establish a provider's configured backup retention, deletion, or recovery of previously revoked upstream credentials. Reconcile restored provider connections before enabling connector execution.

The broker records one dispatch admission in PostgreSQL immediately before the SDK sends the approved tool call. The admission checks the actual wire arguments, active project/key, current connector revision, and approval expiration. A restarted host can recover the same receipt or audit ID. A crash after reservation or dispatch with no persisted result stays unresolved. Reconcile at the downstream provider before issuing a new request.

For operator-configured OAuth providers with an RFC 7009 endpoint, set `revocation_url` on the token issuer's HTTPS origin. The owner disconnect path removes the local connection and reports remote revocation acceptance separately. GitHub's legacy disconnect remains manual. A timeout or other ambiguous response requires operator verification at the issuer. HTTP 200 is revocation endpoint acceptance, not independent confirmation of every derived access token.
