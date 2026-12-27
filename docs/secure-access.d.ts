export type ConnectionId = string;
export type CredentialKind = 'none' | 'bearer' | 'oauth';
export type RequestSecureInput = {
  href: '/launch#external-mcp' | '/oauth';
};
export type AuthorizedOperation = {
  connectionId: ConnectionId;
  operation: string;
};
export type RegisterConnectionResult = {
  source: `external:${string}`;
  tools: string[];
  execution_verified: false;
};
export type ValidateConnectionResult = {
  discovered: true;
  tools: {name: string; description: string; inputSchema: object; contract: string}[];
  contract: string;
  execution_verified: false;
};
export type RequestCredentialAccess = {
  scopes: [`external:read:${string}:${string}`];
  expires_in_seconds?: number;
};
export type ExecuteAuthorizedOperation = {
  arguments: {[key: string]: unknown};
};
export type GetConnectionStatusResult = {
  source_id: ConnectionId;
  operation: string;
  source_revision: number;
  auth_kind: CredentialKind;
  registered: true;
};
export type ExecutionReceipt = {
  id: string;
  source_id: ConnectionId;
  operation: string;
  source_revision: number;
  state: 'started' | 'denied' | 'provider_success' | 'provider_error' | 'outcome_unknown';
  created_at: string;
  completed_at: string | null;
};
export type RevokeConnectionResult = {removed: boolean};
