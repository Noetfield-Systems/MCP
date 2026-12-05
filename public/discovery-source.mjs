// A coarse, voluntary/observed referral category for the existing consented inquiry.
export const DISCOVERY_SOURCES=Object.freeze(['direct','organic','github','referral','community','social','web3','partner','other','mcpfield','serverdex','protocolprobe','fastdrop','mcp_registry','glama']);
const domains={'mcpfield.com':'mcpfield','serverdex.io':'serverdex','protocolprobe.com':'protocolprobe','fastdrop.dev':'fastdrop','registry.modelcontextprotocol.io':'mcp_registry','glama.ai':'glama','github.com':'github'};
export function discoverySource(search='',referrer=''){
 const explicit=new URLSearchParams(search).get('utm_source')?.trim().toLowerCase();
 if(explicit&&DISCOVERY_SOURCES.includes(explicit)&&explicit!=='direct'&&explicit!=='other')return explicit;
 try{const hostname=new URL(referrer).hostname.toLowerCase().replace(/^www\./,'');if(Object.hasOwn(domains,hostname))return domains[hostname]}catch{}
 return explicit&&DISCOVERY_SOURCES.includes(explicit)?explicit:'direct';
}
export function inquiryHref(source){const q=new URLSearchParams({track:'api_business',utm_source:DISCOVERY_SOURCES.includes(source)?source:'direct'});return '/collaborate?'+q+'#apply'}
