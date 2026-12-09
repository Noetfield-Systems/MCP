#!/usr/bin/env node
import {pathToFileURL} from 'node:url';

export const CHROME_DEVTOOLS_MCP_VERSION = '1.16.0';

export function normalizeLoopbackBrowserUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('INVALID_BROWSER_URL'); }
  const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);
  if (url.protocol !== 'http:' || !loopback.has(url.hostname) ||
      url.username || url.password || url.pathname !== '/' ||
      url.search || url.hash) {
    throw new Error('BROWSER_URL_MUST_BE_LOCAL_LOOPBACK_HTTP');
  }
  return url.origin;
}

export function buildChromeDevToolsConfig({mode = 'auto-connect', browserUrl} = {}) {
  const args = ['--yes', `chrome-devtools-mcp@${CHROME_DEVTOOLS_MCP_VERSION}`];
  if (mode === 'auto-connect') {
    args.push('--autoConnect');
  } else if (mode === 'browser-url') {
    if (!browserUrl) throw new Error('BROWSER_URL_REQUIRED');
    args.push(`--browser-url=${normalizeLoopbackBrowserUrl(browserUrl)}`);
  } else {
    throw new Error('INVALID_CONNECTION_MODE');
  }
  args.push('--devtools-comments', '--redact-network-headers',
    '--no-usage-statistics', '--no-performance-crux');
  return {
    mcpServers: {
      'chrome-devtools': {
        command: 'npx',
        args
      }
    }
  };
}

function parseArgs(argv) {
  const options = {mode: 'auto-connect'};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') return {help: true};
    if (arg === '--mode' && argv[i + 1]) options.mode = argv[++i];
    else if (arg.startsWith('--mode=')) options.mode = arg.slice(7);
    else if (arg === '--browser-url' && argv[i + 1]) options.browserUrl = argv[++i];
    else if (arg.startsWith('--browser-url=')) options.browserUrl = arg.slice(14);
    else throw new Error('UNKNOWN_ARGUMENT');
  }
  return options;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) {
      process.stdout.write('Usage: node scripts/chrome-devtools-mcp-config.mjs [--mode auto-connect|browser-url] [--browser-url http://127.0.0.1:9222]\n');
    } else {
      process.stdout.write(JSON.stringify(buildChromeDevToolsConfig(options), null, 2) + '\n');
    }
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
