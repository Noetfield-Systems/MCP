// Private boot-time commissioning readback. No HTTP endpoint or grants.
export async function lookupHeadOwner(query,env){
 const sub=env.HEAD_AGENT_OWNER_LOOKUP_GOOGLE_SUBJECT,email=env.HEAD_AGENT_OWNER_LOOKUP_EMAIL;
 if(typeof sub!=='string'||!/^[0-9]{10,40}$/.test(sub)||typeof email!=='string'||email.length>254||!email.includes('@'))return {status:'INVALID_LOOKUP_INPUT'};
 const {rows}=await query("SELECT a.id::text AS id FROM account_identities i JOIN accounts a ON a.id=i.account_id WHERE i.provider='google' AND i.subject=$1 AND lower(a.email)=lower($2) AND a.email_verified_at IS NOT NULL LIMIT 2",[sub,email]);
 if(rows.length!==1)return {status:rows.length?'AMBIGUOUS':'NO_VERIFIED_MATCH'};
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rows[0].id))return {status:'INVALID_ACCOUNT_ID'};
 return {status:'VERIFIED_GOOGLE_LINK',account_id:rows[0].id};
}
