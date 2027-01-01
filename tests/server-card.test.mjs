import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {buildServerCard,mountServerCardRoutes,SERVER_CARD_MEDIA_TYPE,SERVER_CARD_PATHS,buildAICatalog,mountAICatalogRoute,AI_CATALOG_MEDIA_TYPE,AI_CATALOG_PATH} from '../src/server-card.mjs';
import {MCP_PROTOCOL_VERSION,SERVER_VERSION} from '../src/version.mjs';

const registryManifest=JSON.parse(readFileSync(new URL('../server.json',import.meta.url),'utf8'));
const card=buildServerCard(registryManifest,MCP_PROTOCOL_VERSION);

test('Server Card reuses official Registry identity and negotiated protocol version',()=>{
  assert.equal(card.$schema,'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json');
  assert.equal(card.name,registryManifest.name);
  assert.equal(card.version,SERVER_VERSION);
  assert.equal(card.version,registryManifest.version);
  assert.equal(card.title,registryManifest.title);
  assert.equal(card.description,registryManifest.description);
  assert.ok(card.description.length<=100);
  assert.equal(card.websiteUrl,'https://mcp.noetfield.com');
  assert.deepEqual(card.repository,registryManifest.repository);
  assert.deepEqual(card.remotes,[{
    type:'streamable-http',
    url:'https://mcp.noetfield.com/mcp/foundry',
    supportedProtocolVersions:[MCP_PROTOCOL_VERSION],
  }]);
  assert.equal('tools' in card,false,'a static Server Card must not enumerate dynamic tools');
  assert.equal('resources' in card,false);
});

test('well-known and endpoint-suffix routes serve the same cacheable Server Card',async()=>{
  const app=express();
  mountServerCardRoutes(app,card);
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  try{
    let etag=null;
    for(const path of SERVER_CARD_PATHS){
      const response=await fetch(origin+path,{headers:{Accept:SERVER_CARD_MEDIA_TYPE}});
      assert.equal(response.status,200);
      assert.equal(response.headers.get('content-type'),SERVER_CARD_MEDIA_TYPE);
      assert.equal(response.headers.get('access-control-allow-origin'),'*');
      assert.equal(response.headers.get('cache-control'),'public, max-age=3600');
      assert.equal(response.headers.get('vary'),'Accept');
      assert.ok(response.headers.get('etag'));
      assert.deepEqual(await response.json(),card);
      if(etag)assert.equal(response.headers.get('etag'),etag);
      etag=response.headers.get('etag');
    }
  }finally{
    server.closeAllConnections();
    await new Promise((resolve)=>server.close(resolve));
  }
});

test('Server Card supports ETag revalidation, HEAD and CORS preflight',async()=>{
  const app=express();
  mountServerCardRoutes(app,card);
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port+SERVER_CARD_PATHS[0];
  try{
    const first=await fetch(url);
    const etag=first.headers.get('etag');
    assert.ok(etag);
    await first.arrayBuffer();
    const notModified=await fetch(url,{headers:{'If-None-Match':etag}});
    assert.equal(notModified.status,304);
    assert.equal(await notModified.text(),'');
    const head=await fetch(url,{method:'HEAD'});
    assert.equal(head.status,200);
    assert.equal(await head.text(),'');
    const options=await fetch(url,{method:'OPTIONS'});
    assert.equal(options.status,204);
    assert.equal(options.headers.get('access-control-allow-methods'),'GET, HEAD, OPTIONS');
    assert.equal(options.headers.get('access-control-allow-headers'),'Accept, If-None-Match');
  }finally{
    server.closeAllConnections();
    await new Promise((resolve)=>server.close(resolve));
  }
});

test('invalid protocol or non-HTTPS Registry source is rejected',()=>{
  assert.throws(()=>buildServerCard({...registryManifest,remotes:[{type:'streamable-http',url:'http://example.com/mcp'}]},MCP_PROTOCOL_VERSION),/INVALID_SERVER_CARD_REMOTE/);
  assert.throws(()=>buildServerCard(registryManifest,''),/INVALID_SERVER_CARD_SOURCE/);
});

test('well-known AI Catalog publishes one domain-anchored entry for the Server Card',()=>{
  const catalog=buildAICatalog('https://mcp.noetfield.com/mcp/foundry/server-card');
  assert.deepEqual(catalog,{
    specVersion:'1.0',
    entries:[{
      identifier:'urn:air:mcp.noetfield.com:mcp:foundry',
      type:SERVER_CARD_MEDIA_TYPE,
      url:'https://mcp.noetfield.com/mcp/foundry/server-card',
    }],
  });
  assert.throws(()=>buildAICatalog('http://mcp.noetfield.com/mcp/foundry/server-card'),/INVALID_AI_CATALOG_SERVER_CARD_URL/);
  assert.throws(()=>buildAICatalog('https://evil.example/mcp/foundry/server-card'),/INVALID_AI_CATALOG_SERVER_CARD_URL/);
});

test('well-known AI Catalog serves the standard media type and cache validators',async()=>{
  const catalog=buildAICatalog('https://mcp.noetfield.com/mcp/foundry/server-card');
  const app=express();
  mountAICatalogRoute(app,catalog);
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port+AI_CATALOG_PATH;
  try{
    const first=await fetch(url,{headers:{Accept:AI_CATALOG_MEDIA_TYPE}});
    assert.equal(first.status,200);
    assert.equal(first.headers.get('content-type'),AI_CATALOG_MEDIA_TYPE);
    assert.equal(first.headers.get('cache-control'),'public, max-age=3600');
    assert.equal(first.headers.get('access-control-allow-origin'),'*');
    const etag=first.headers.get('etag');
    assert.ok(etag);
    assert.deepEqual(await first.json(),catalog);
    const again=await fetch(url,{headers:{'If-None-Match':etag}});
    assert.equal(again.status,304);
  }finally{
    server.closeAllConnections();
    await new Promise((resolve)=>server.close(resolve));
  }
});
