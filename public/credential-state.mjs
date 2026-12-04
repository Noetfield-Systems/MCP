// Shared UI state; no access or refresh secret is ever returned.
export function credentialState(key,now=Date.now()){
 if(key.revoked_at)return 'Revoked';
 if(!key.expires_at||Date.parse(key.expires_at)>now)return 'Active';
 if(key.oauth_client_id&&key.renewable&&Date.parse(key.oauth_refresh_expires_at)>now)return 'Renewable';
 return 'Expired';
}
