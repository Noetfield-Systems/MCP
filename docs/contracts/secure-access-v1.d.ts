export type UUID = string;
export type SHA256 = string;
export type Arguments = Record<string, unknown>;
export type CreateGrant = {
  project_id: UUID; workload_id: UUID; source_id: UUID; operation: string; expires_in_seconds?: number;
};
export type RequestApproval = {request_id: UUID; workflow_id: UUID; arguments: Arguments};
export type Review = {decision: 'approve' | 'deny'; binding_sha256: SHA256};
export type Execute = {arguments: Arguments};
export type Binding = {
  request_id: UUID; workflow_id: UUID; project_id: UUID; workload_id: UUID; source_id: UUID;
  operation: string; source_revision: number; arguments_sha256: SHA256;
};
export type Approval = {
  binding: Binding; binding_sha256: SHA256;
  state: 'pending' | 'approved' | 'denied' | 'expired' | 'consumed'; expires_at: string;
};
export type Execution = {state: 'outcome_unknown'; audit_id: UUID} | SignedReceipt;
export type SignedReceipt = {
  receipt: {
    version: 'foundry.secure-access.receipt.v1'; binding: Binding; binding_sha256: SHA256; audit_id: UUID;
    state: 'provider_success' | 'provider_error' | 'outcome_unknown' | 'denied';
    verification: 'authenticated_mcp_response' | 'no_provider_result'; observed_at: string;
  };
  key_id: SHA256;
  signature: string;
};
