import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  CHROME_DEVTOOLS_MCP_VERSION,
  buildChromeDevToolsConfig,
  normalizeLoopbackBrowserUrl
} from '../scripts/chrome-devtools-mcp-config.mjs';

test('pins the current upstream release and enables its DevTools comments capability', () => {
  assert.equal(CHROME_DEVTOOLS_MCP_VERSION, '1.16.0');
  const config = buildChromeDevToolsConfig();
  const server = config.mcpServers['chrome-devtools'];
  assert.equal(server.command, 'npx');
  assert.equal(server.args[0], '--yes');
  assert.equal(server.args[1], 'chrome-devtools-mcp@1.16.0');
  assert.ok(server.args.includes('--autoConnect'));
  assert.ok(server.args.includes('--devtools-comments'));
  assert.ok(server.args.includes('--redact-network-headers'));
  assert.ok(server.args.includes('--no-usage-statistics'));
  assert.ok(server.args.includes('--no-performance-crux'));
  assert.equal(server.args.includes('--headless'), false);
  assert.equal(server.args.includes('--experimental-devtools'), false);
});

test('manual connection accepts only a loopback browser endpoint', () => {
  assert.equal(normalizeLoopbackBrowserUrl('http://127.0.0.1:9222'), 'http://127.0.0.1:9222');
  assert.equal(normalizeLoopbackBrowserUrl('http://localhost:9222/'), 'http://localhost:9222');
  const config = buildChromeDevToolsConfig({mode: 'browser-url', browserUrl: 'http://[::1]:9222'});
  assert.ok(config.mcpServers['chrome-devtools'].args.includes('--browser-url=http://[::1]:9222'));
});

test('manual connection rejects non-loopback, non-HTTP and credential-bearing endpoints', () => {
  for (const value of [
    'https://127.0.0.1:9222',
    'http://192.168.1.10:9222',
    'http://example.com:9222',
    'http://user:pass@127.0.0.1:9222',
    'http://127.0.0.1:9222/json',
    'http://127.0.0.1:9222/?token=secret',
    'not-a-url'
  ]) assert.throws(() => normalizeLoopbackBrowserUrl(value));
});

test('configuration rejects missing endpoints and unknown connection modes', () => {
  assert.throws(() => buildChromeDevToolsConfig({mode: 'browser-url'}), /BROWSER_URL_REQUIRED/);
  assert.throws(() => buildChromeDevToolsConfig({mode: 'remote'}), /INVALID_CONNECTION_MODE/);
});

test('checked-in example matches the generated auto-connect configuration', () => {
  const example = JSON.parse(readFileSync(new URL('../examples/chrome-devtools-mcp.json', import.meta.url), 'utf8'));
  assert.deepEqual(example, buildChromeDevToolsConfig());
});
