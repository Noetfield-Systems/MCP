#!/usr/bin/env node
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';

const sessionId = randomUUID();
const env = {...process.env, CHROME_DEVTOOLS_SESSION_ID: sessionId};
const packageArgs = ['--yes', '--package=chrome-devtools-mcp@1.16.0', 'chrome-devtools'];
const rpcTimeout = '--rpc-timeout=120s';

function run(args, label) {
  const cliArgs = args[0] === 'start' ? args : [...args, rpcTimeout];
  const result = spawnSync('npx', [...packageArgs, ...cliArgs], {
    encoding: 'utf8', env, timeout: 150_000, maxBuffer: 8 * 1024 * 1024
  });
  const output = `${result.stdout || ''}\n${result.stderr || ''}`;
  if (result.error) throw result.error;
  assert.equal(result.status, 0, `${label} failed (exit ${result.status}):\n${output.slice(-5000)}`);
  return output;
}

export function findPageId(output) {
  const patterns = [
    /"pageId"\s*:\s*(\d+)/i,
    /"page_id"\s*:\s*(\d+)/i,
    /page\s*id\s*[:#]?\s*(\d+)/i,
    /\bID\s*[:=]\s*(\d+)/i,
    /(?:^|[|\s])(\d+)\s+https?:\/\/example\.com(?:\/|\b)/im
  ];
  for (const pattern of patterns) {
    const match = output.match(pattern);
    if (match) return Number(match[1]);
  }
  try {
    const first = output.indexOf('{');
    const last = output.lastIndexOf('}');
    if (first < 0 || last <= first) return null;
    const value = JSON.parse(output.slice(first, last + 1));
    const visit = node => {
      if (!node || typeof node !== 'object') return null;
      if (!Array.isArray(node) && typeof node.url === 'string' &&
          node.url.includes('example.com')) {
        const id = node.pageId ?? node.page_id ?? node.id;
        if (Number.isInteger(Number(id))) return Number(id);
      }
      for (const child of Object.values(node)) {
        const found = visit(child);
        if (found !== null) return found;
      }
      return null;
    };
    return visit(value);
  } catch { return null; }
}

let started = false;
try {
  run(['start', '--headless', '--isolated', '--no-usage-statistics',
    '--no-performance-crux', '--redact-network-headers'], 'Chrome DevTools daemon start');
  started = true;
  const opened = run(['new_page', 'https://example.com', '--output-format=json'], 'open fixture page');
  const pages = run(['list_pages', '--output-format=json'], 'list pages');
  const pageId = findPageId(opened) ?? findPageId(pages);
  assert.ok(Number.isInteger(pageId), `Could not identify example.com page ID:\n${pages.slice(-5000)}`);

  const snapshot = run(['take_snapshot', String(pageId), '--output-format=json'], 'full DOM accessibility snapshot');
  assert.match(snapshot, /This domain is for use in documentation examples/i, 'full snapshot contains the live fixture page content');

  const scopedSnapshot = run([
    'take_snapshot', String(pageId), '--selector=a', '--output-format=json'
  ], 'element-scoped accessibility snapshot');
  assert.match(scopedSnapshot, /Learn more/i, 'scoped snapshot contains the selected fixture link');

  const network = run(['list_network_requests', String(pageId), '--output-format=json'], 'network inspection');
  assert.match(network, /example\.com/i, 'network inspection contains the fixture origin');

  process.stdout.write(JSON.stringify({
    status: 'PASS', server: 'chrome-devtools-mcp@1.16.0',
    session: 'isolated-ci-session', page: 'https://example.com',
    checks: ['daemon_start', 'new_page', 'list_pages', 'full_accessibility_snapshot',
      'element_scoped_accessibility_snapshot', 'list_network_requests', 'rpc_timeout_override']
  }, null, 2) + '\n');
} finally {
  if (started) {
    const stopped = spawnSync('npx', [...packageArgs, 'stop'], {
      encoding: 'utf8', env, timeout: 30_000, maxBuffer: 1024 * 1024
    });
    if (stopped.status !== 0) {
      process.stderr.write(`Chrome DevTools daemon cleanup warning: ${stopped.stderr || stopped.stdout || stopped.status}\n`);
    }
  }
}
