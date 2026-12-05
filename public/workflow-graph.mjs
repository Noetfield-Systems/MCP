// Display-only projection of the existing execution dependency contract. Server remains authoritative.
export function graphRefs(value,found=new Set()){
 if(value&&typeof value==='object'){if(typeof value.$ref==='string')found.add(value.$ref.split('.')[0]);else for(const v of Object.values(value))graphRefs(v,found)}return found;
}
export function layoutWorkflow(nodes){
 const columns=new Map(),points=[],edges=[],problems=[];const seen=new Map();
 for(const [i,n] of nodes.entries()){
  const refs=new Set([...(n.dependsOn??(i?[nodes[i-1].id]:[])),...graphRefs(['mcp_read','mcp_write'].includes(n.type)?n.args:n.value),...graphRefs(n.when),...(i?[nodes[0].id]:[]),...(n.type==='output'?nodes.slice(0,-1).map(x=>x.id):[])]);
  const dependencies=[...refs].filter(id=>{if(!seen.has(id)){problems.push({node:n.id,dependency:id});return false}return true});
  const depth=dependencies.length?1+Math.max(...dependencies.map(id=>seen.get(id).depth)):0;
  const lane=columns.get(depth)||0;columns.set(depth,lane+1);
  const p={id:n.id,depth,lane,x:24+depth*222,y:24+lane*116};points.push(p);seen.set(n.id,p);
  for(const id of dependencies)edges.push({from:id,to:n.id,guard:n.when?.$ref?.split('.')[0]===id});
 }
 return {points,edges,problems,width:Math.max(440,...points.map(p=>p.x+192)),height:Math.max(160,...points.map(p=>p.y+112))};
}
