// One-way data preservation import: legacy Neon/Postgres -> Foundry DO SQLite.
// Run only when the legacy quota allows connections again. Idempotent
// (ON CONFLICT DO NOTHING), never deletes or modifies the source.
// Requires: DATABASE_URL (source, read-only use), FOUNDRY_EDGE_INTERNAL_KEY.
import pg from 'pg';
const src=new pg.Pool({connectionString:process.env.DATABASE_URL,max:2});
const edge=process.env.FOUNDRY_EDGE_INTERNAL_KEY;
if(!process.env.DATABASE_URL||!edge)throw new Error('DATABASE_URL and FOUNDRY_EDGE_INTERNAL_KEY required');
async function doQuery(sql,args){
 const r=await fetch('https://mcp.noetfield.com/__db/query',{method:'POST',headers:{'content-type':'application/json','x-foundry-edge-key':edge},body:JSON.stringify({sql,args})});
 if(!r.ok)throw new Error('DO import failed '+r.status+' '+(await r.text()).slice(0,200));
 return r.json();
}
const {rows:tables}=await src.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename");
let total=0;const receipt={};
for(const {tablename} of tables){
 const {rows}=await src.query(`SELECT * FROM "${tablename}"`);
 let inserted=0;
 for(const row of rows){
  const cols=Object.keys(row);
  const sql=`INSERT INTO ${tablename}(${cols.join(',')}) VALUES(${cols.map((_,i)=>'$'+(i+1)).join(',')}) ON CONFLICT DO NOTHING`;
  const out=await doQuery(sql,cols.map(c=>row[c]));
  inserted+=out.rowCount||0;
 }
 receipt[tablename]={source:rows.length,inserted};total+=rows.length;
 console.log(tablename,rows.length,'source,',inserted,'inserted');
}
console.log(JSON.stringify({event:'neon_to_do_import',tables:tables.length,source_rows:total,receipt}));
await src.end();
