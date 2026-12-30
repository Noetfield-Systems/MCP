import {createHash} from 'node:crypto';

export const SERVER_CARD_SCHEMA_URL = 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json';
export const SERVER_CARD_MEDIA_TYPE = 'application/mcp-server-card+json';
export const SERVER_CARD_PATHS = Object.freeze([
  '/.well-known/mcp/server-card.json',
  '/mcp/foundry/server-card',
]);

export function buildServerCard(registryManifest, protocolVersion) {
  if (!registryManifest || typeof registryManifest !== 'object'
      || typeof registryManifest.name !== 'string'
      || typeof registryManifest.version !== 'string'
      || typeof registryManifest.description !== 'string'
      || registryManifest.description.length < 1 || registryManifest.description.length > 100
      || typeof protocolVersion !== 'string' || !protocolVersion
      || !Array.isArray(registryManifest.remotes) || registryManifest.remotes.length === 0) {
    throw new Error('INVALID_SERVER_CARD_SOURCE');
  }
  const remotes = registryManifest.remotes.map((remote) => {
    if (!remote || remote.type !== 'streamable-http'
        || typeof remote.url !== 'string' || !/^https:\/\//.test(remote.url)) {
      throw new Error('INVALID_SERVER_CARD_REMOTE');
    }
    return { type: remote.type, url: remote.url, supportedProtocolVersions: [protocolVersion] };
  });
  return Object.freeze({
    $schema: SERVER_CARD_SCHEMA_URL,
    name: registryManifest.name,
    version: registryManifest.version,
    description: registryManifest.description,
    ...(typeof registryManifest.title === 'string' ? { title: registryManifest.title } : {}),
    websiteUrl: 'https://mcp.noetfield.com',
    ...(registryManifest.repository ? { repository: registryManifest.repository } : {}),
    remotes,
  });
}

export function mountServerCardRoutes(app, card) {
  const body = JSON.stringify(card);
  const etag = '"sha256-' + createHash('sha256').update(body).digest('hex') + '"';
  const serve = (req, res) => {
    res.set({
      'Content-Type': SERVER_CARD_MEDIA_TYPE,
      'Cache-Control': 'public, max-age=3600',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Allow-Headers': 'Accept, If-None-Match',
      'Access-Control-Expose-Headers': 'ETag',
      'Vary': 'Accept',
      'ETag': etag,
    });
    if (req.method === 'OPTIONS') return res.status(204).end();
    const candidates = String(req.get('if-none-match') || '').split(',').map((value) => value.trim());
    if (candidates.includes('*') || candidates.includes(etag)) return res.status(304).end();
    if (req.method === 'HEAD') return res.status(200).end();
    return res.status(200).send(body);
  };
  app.get(SERVER_CARD_PATHS, serve);
  app.head(SERVER_CARD_PATHS, serve);
  app.options(SERVER_CARD_PATHS, serve);
}

export const AI_CATALOG_MEDIA_TYPE = 'application/ai-catalog+json';
export const AI_CATALOG_PATH = '/.well-known/ai-catalog.json';

export function buildAICatalog(serverCardUrl) {
  let parsed;
  try { parsed = new URL(serverCardUrl); } catch { throw new Error('INVALID_AI_CATALOG_SERVER_CARD_URL'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash
      || parsed.hostname !== 'mcp.noetfield.com'
      || parsed.pathname !== '/mcp/foundry/server-card') {
    throw new Error('INVALID_AI_CATALOG_SERVER_CARD_URL');
  }
  return Object.freeze({
    specVersion: '1.0',
    entries: [{
      identifier: 'urn:air:mcp.noetfield.com:mcp:foundry',
      type: SERVER_CARD_MEDIA_TYPE,
      url: parsed.toString(),
    }],
  });
}

export function mountAICatalogRoute(app, catalog) {
  const body = JSON.stringify(catalog);
  const etag = '"sha256-' + createHash('sha256').update(body).digest('hex') + '"';
  const serve = (req, res) => {
    res.set({
      'Content-Type': AI_CATALOG_MEDIA_TYPE,
      'Cache-Control': 'public, max-age=3600',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Allow-Headers': 'Accept, If-None-Match',
      'Access-Control-Expose-Headers': 'ETag',
      'Vary': 'Accept',
      'ETag': etag,
    });
    if (req.method === 'OPTIONS') return res.status(204).end();
    const candidates = String(req.get('if-none-match') || '').split(',').map((value) => value.trim());
    if (candidates.includes('*') || candidates.includes(etag)) return res.status(304).end();
    if (req.method === 'HEAD') return res.status(200).end();
    return res.status(200).send(body);
  };
  app.get(AI_CATALOG_PATH, serve);
  app.head(AI_CATALOG_PATH, serve);
  app.options(AI_CATALOG_PATH, serve);
}
