// PostgreSQL -> SQLite translation for the Foundry Durable Object store.
// Cloudflare is the infrastructure: the Worker's own DO SQLite storage is
// the database. Neon/Postgres is no longer a runtime dependency; this layer
// lets the existing SQL surface run unchanged on DO SQLite.
const NOW="strftime('%Y-%m-%dT%H:%M:%fZ','now')";
function stripComments(sql){return sql.replace(/--[^\n]*/g,'');}
export function splitStatements(sql){
 const out=[];let cur='',i=0;
 while(i<sql.length){
  const c=sql[i];
  if(c==="'"){cur+=c;i++;while(i<sql.length){cur+=sql[i];if(sql[i]==="'"){if(sql[i+1]==="'"){cur+=sql[++i];}else{i++;break;}}i++;}continue;}
  if(c==='"'){cur+=c;i++;while(i<sql.length&&sql[i]!=='"')cur+=sql[i++];if(i<sql.length)cur+=sql[i++];continue;}
  if(c==='$'){const m=/^\$[A-Za-z_][A-Za-z0-9_]*\$/.exec(sql.slice(i));if(m){const tag=m[0],end=sql.indexOf(tag,i+tag.length);const stop=end<0?sql.length:end+tag.length;cur+=sql.slice(i,stop);i=stop;continue;}}
  if(c==='-'&&sql[i+1]==='-'){while(i<sql.length&&sql[i]!=='\n')i++;continue;}
  if(c===';' ){if(cur.trim())out.push(cur.trim());cur='';i++;continue;}
  cur+=c;i++;
 }
 if(cur.trim())out.push(cur.trim());
 return out;
}
function encode(v){
 if(v===undefined)return null;
 if(typeof v==='boolean')return v?1:0;
 if(v instanceof Date)return v.toISOString();
 if(Array.isArray(v)||(v&&typeof v==='object'))return JSON.stringify(v);
 return v;
}
export function decodeRow(row){
 const o={};
 for(const[k,v]of Object.entries(row)){
  if(typeof v==='string'&&(v.startsWith('{')||v.startsWith('['))){
   try{const p=JSON.parse(v);o[k]=(p&&typeof p==='object')?p:v;continue;}catch{}
  }
  o[k]=v;
 }
 return o;
}
function translateOne(raw,args){
 let sql=stripComments(raw).trim();
 if(!sql)return null;
 if(/^DO\s+\$/i.test(sql))return null;
 if(/USING\s+gin\b/i.test(sql))return null; // pg full-text index; SQLite uses LIKE scans at this scale // pg-only migration block; schema is created fresh in SQLite
 if(/pg_advisory_(xact_)?(un)?lock/i.test(sql))return{sql:'SELECT 1 AS locked',args:[]};
 if(/FROM\s+pg_(constraint|class|namespace|attribute)/i.test(sql))return{sql:'SELECT NULL AS constraint_name WHERE 0',args:[]};
 const outArgs=[];
 // $n=ANY(col) / expr=ANY(col): col stores a JSON array
 sql=sql.replace(/(\$(\d+)|[A-Za-z_][\w.]*(\|\|[^=]*?)?)\s*=\s*ANY\s*\(\s*([A-Za-z_][\w.]*)\s*\)/gi,(m,lhs,n,rest,col)=>{
  return `EXISTS(SELECT 1 FROM json_each(${col}) WHERE value=${lhs})`;
 });
 // col=ANY($n) with array arg expands to IN (...)
 sql=sql.replace(/([A-Za-z_][\w.]*)\s*=\s*ANY\s*\(\s*\$(\d+)(?:::[a-z]+(?:\[\])?)?\s*\)/gi,(m,col,n)=>{
  const v=args[Number(n)-1];const arr=Array.isArray(v)?v:[v];
  return `${col} IN (${arr.map(()=>'$'+n).join(',')})`;
 });
 // jsonb_set(col,ARRAY[$n],to_jsonb(expr),true)
 sql=sql.replace(/jsonb_set\(\s*([A-Za-z_][\w.]*)\s*,\s*ARRAY\[\$(\d+)(?:::[a-z]+)?\]\s*,\s*to_jsonb\((.+?)\)\s*(?:,\s*true)?\s*\)/gi,
  (m,col,n,expr)=>`json_set(${col},'$.'||$${n},${expr})`);
 sql=sql
  .replace(/\bjsonb_build_object\s*\(/gi,'json_object(')
  .replace(/\bjsonb_agg\s*\(/gi,'json_group_array(')
  .replace(/\bjsonb_array_length\s*\(/gi,'json_array_length(')
  .replace(/\bto_jsonb\s*\(\s*([A-Za-z_][\w.]*)\s*\)/gi,(m,x)=>`json_object(${x})`)
  .replace(/([A-Za-z_][\w.]*)\s*->>\s*\$(\d+)/g,(m,col,n)=>`json_extract(${col},'$.'||$${n})`)
  .replace(/([A-Za-z_][\w.]*)\s*->>\s*'([^']+)'/g,"json_extract($1,'$.$2')")
  .replace(/([A-Za-z_][\w.]*)\s*->\s*'([^']+)'/g,"json_extract($1,'$.$2')")
  .replace(/\bdate_trunc\(\s*'day'\s*,\s*([^)]+?)\)/gi,"date($1)")
  .replace(/\bdate_trunc\(\s*'month'\s*,\s*now\(\)[^)]*\)[^)]*\)/gi,"date('now','start of month')")
  .replace(/\bdate_trunc\(\s*'month'\s*,\s*([^)]+?)\)/gi,"date($1,'start of month')")
  .replace(/\bstrpos\s*\(/gi,'instr(')
  .replace(/\bgen_random_uuid\(\)/gi,"(lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',abs(random())%4+1,1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6))))")
  .replace(/~\s*'\^\[a-z\]\[a-z0-9_\]\{1,39\}\$'/g,"GLOB '[a-z]*'")
  .replace(/\bILIKE\b/gi,'LIKE')
  .replace(/\s+FOR\s+UPDATE\b/gi,'')
  .replace(/\s+AT\s+TIME\s+ZONE\s+'[^']+'/gi,'');
 const upd=/^UPDATE\s+([A-Za-z_]\w*)\s+([A-Za-z_]\w*)\s+SET/i.exec(sql);if(upd){sql=sql.replace(new RegExp('\\b'+upd[2]+'\\.','g'),upd[1]+'.').replace(/^UPDATE\s+([A-Za-z_]\w*)\s+([A-Za-z_]\w*)\s+SET/i,'UPDATE $1 SET');}
 // interval arithmetic: X +/- interval 'N unit'
 sql=sql.replace(/(now\(\)|\$(\d+)|[A-Za-z_][\w.]*)\s*([+-])\s*interval\s*'(\d+)\s+(second|minute|hour|day|week|month|year)s?'/gi,
  (m,base,n,sign,num,unit)=>{
   const b=base.toLowerCase()==='now()'?"'now'":base;
   return `strftime('%Y-%m-%dT%H:%M:%fZ',${b},'${sign}${num} ${unit}s')`;
  });
 sql=sql.replace(/\bnow\(\)/gi,NOW).replace(/DEFAULT\s+(strftime\()/gi,'DEFAULT ($1').replace(/(DEFAULT \(strftime\('[^']+','now'(?:,'[+-][^']+')?)\)/g,'$1))');
 // DDL types
 sql=sql
  .replace(/\bbigserial\b/gi,'integer')
  .replace(/\bserial\b/gi,'integer')
  .replace(/\btimestamptz\b/gi,'text')
  .replace(/\bjsonb\b/gi,'text')
  .replace(/\bbytea\b/gi,'blob')
  .replace(/\buuid\b/gi,'text')
  .replace(/\bbigint\b/gi,'integer')
  .replace(/\bboolean\b/gi,'integer')
  .replace(/\btext\[\]/gi,'text')
  .replace(/\bdouble precision\b/gi,'real')
  .replace(/\bADD COLUMN IF NOT EXISTS\b/gi,'ADD COLUMN')
  .replace(/\bDEFAULT\s+false\b/gi,'DEFAULT 0')
  .replace(/\bDEFAULT\s+true\b/gi,'DEFAULT 1')
  .replace(/=\s*false\b/gi,'=0')
  .replace(/=\s*true\b/gi,'=1')
  .replace(/\(\s*false\s*\)/gi,'(0)')
  .replace(/,\s*false\s*\)/gi,',0)')
  .replace(/,\s*true\s*\)/gi,',1)');
 if(/^INSERT/i.test(sql)&&/\bSELECT\b/i.test(sql)&&/\bON CONFLICT\b/i.test(sql)&&!/\bWHERE\b[^)]*\bON CONFLICT\b/i.test(sql))sql=sql.replace(/\bON CONFLICT\b/i,'WHERE true ON CONFLICT');
 // strip casts ::type, ::type[]
 sql=sql.replace(/::[a-zA-Z_][a-zA-Z0-9_]*(\[\])?/g,'');
 // $n -> ? collecting args in occurrence order
 sql=sql.replace(/\$(\d+)/g,(m,n)=>{outArgs.push(encode(args[Number(n)-1]));return '?';});
 return{sql,args:outArgs};
}
export function translate(sql,args=[]){
 return splitStatements(sql).map(s=>translateOne(s,args)).filter(Boolean);
}
