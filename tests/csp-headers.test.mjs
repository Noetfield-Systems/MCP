import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { CONTENT_SECURITY_POLICY, SECURITY_HEADERS } from '../src/security-headers.mjs';
import { compileIntegration } from '../src/plugin-kit/integration-kit.mjs';
import { renderOperational } from '../src/plugin-kit/operational-render.mjs';

const integrationDescriptor = JSON.parse(readFileSync(new URL('../src/plugin-kit/capability.json', import.meta.url), 'utf8'));
const operationalDescriptor = JSON.parse(readFileSync(new URL('../src/plugin-kit/operational.json', import.meta.url), 'utf8'));

const FORBIDDEN_FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);
const LOCAL_BASE = 'https://foundry.invalid/';

function parseDirectives(policy) {
  return new Map(policy.split(';').map((part) => {
    const [name, ...values] = part.trim().split(/\s+/);
    return [name, values];
  }));
}

function referencedHosts(source) {
  const references = [];
  for (const match of source.matchAll(/\b(?:href|src)\s*=\s*(["'])(.*?)\1/gi)) {
    references.push(match[2]);
  }
  for (const match of source.matchAll(/url\(\s*(?:(")(.*?)\1|(')(.*?)\3|([^)]*))\s*\)/gi)) {
    references.push(match[2] ?? match[4] ?? match[5]?.trim() ?? '');
  }
  const hosts = [];
  for (const reference of references) {
    let parsed;
    try {
      parsed = new URL(reference, LOCAL_BASE);
    } catch {
      continue;
    }
    if (parsed.origin !== new URL(LOCAL_BASE).origin && parsed.hostname) {
      hosts.push(parsed.hostname.toLowerCase());
    }
  }
  return hosts;
}

test('CSP has no unsafe inline styles or third-party font origins; HSTS + COOP present', () => {
  const directives = parseDirectives(CONTENT_SECURITY_POLICY);
  assert.deepEqual(directives.get('style-src'), ["'self'"]);
  assert.deepEqual(directives.get('style-src-attr'), ["'none'"]);
  assert.deepEqual(directives.get('font-src'), ["'self'"]);
  const sources = [...directives.values()].flat();
  assert.ok(!sources.some((source) => source === "'unsafe-inline'"));
  for (const source of sources) {
    if (/^https?:\/\//i.test(source)) {
      const parsed = new URL(source);
      assert.ok(!FORBIDDEN_FONT_HOSTS.has(parsed.hostname.toLowerCase()), source);
    }
  }
  assert.match(SECURITY_HEADERS['Strict-Transport-Security'], /^max-age=31536000; includeSubDomains$/);
  assert.equal(SECURITY_HEADERS['Cross-Origin-Opener-Policy'], 'same-origin');
});

test('served pages and stylesheets do not request third-party font origins', () => {
  const root = new URL('../public/', import.meta.url);
  const pages = readdirSync(root).filter((file) => file.endsWith('.html'));
  const stylesheets = readdirSync(root).filter((file) => file.endsWith('.css'));
  assert.ok(pages.length > 20);
  assert.ok(stylesheets.includes('csp.css'));
  const cspCss = readFileSync(new URL('csp.css', root), 'utf8');
  for (const page of pages) {
    const html = readFileSync(new URL(page, root), 'utf8');
    assert.doesNotMatch(html, /\sstyle\s*=/i, page + ': inline style attribute remains');
    assert.doesNotMatch(html, /<style[\s>]/i, page + ': style block remains');
    assert.ok(!referencedHosts(html).some((host) => FORBIDDEN_FONT_HOSTS.has(host)),
      page + ': third-party font origin remains');
    for (const cls of html.matchAll(/\bcsp-s\d+\b/g)) {
      assert.ok(cspCss.includes('.' + cls[0] + '.' + cls[0] + '{'), page + ': ' + cls[0] + ' missing from csp.css');
    }
    if (/\bcsp-s\d+\b/.test(html)) assert.match(html, /href=["']\/csp\.css(?:\?[^"']*)?["']/i, page + ': csp.css not linked');
  }
  for (const stylesheet of stylesheets) {
    const css = readFileSync(new URL(stylesheet, root), 'utf8');
    assert.ok(!referencedHosts(css).some((host) => FORBIDDEN_FONT_HOSTS.has(host)),
      stylesheet + ': third-party font origin remains');
  }
  const generatedKits = [
    ['integration kit', compileIntegration(integrationDescriptor)],
    ['operational kit', renderOperational(operationalDescriptor)],
  ];
  for (const [name, files] of generatedKits) {
    const html = files['connect.html'];
    const css = files['connect.css'];
    assert.ok(html && css, name + ': generated HTML or CSS missing');
    assert.ok(html.includes('href="connect.css"'), name + ': external stylesheet not linked');
    assert.ok(!html.includes('<style'), name + ': inline style block remains');
    assert.ok(!html.includes(' style='), name + ': inline style attribute remains');
    assert.ok(!referencedHosts(html).some((host) => FORBIDDEN_FONT_HOSTS.has(host)),
      name + ': third-party font origin remains in HTML');
    assert.ok(!referencedHosts(css).some((host) => FORBIDDEN_FONT_HOSTS.has(host)),
      name + ': third-party font origin remains in CSS');
  }
  const operator = readFileSync(new URL('operator.js', root), 'utf8');
  assert.doesNotMatch(operator, /\bstyle\s*=/i, 'operator.js: inline style in generated HTML remains');
});

test('server and commerce edge consume the shared security-header module', () => {
  const server = readFileSync(new URL('../src/server.mjs', import.meta.url), 'utf8');
  const edge = readFileSync(new URL('../src/commerce-edge.mjs', import.meta.url), 'utf8');
  assert.match(server, /import\s*\{\s*applySecurityHeaders\s*\}\s*from\s*['"]\.\/security-headers\.mjs['"]/);
  assert.match(server, /applySecurityHeaders\(res\)/);
  assert.match(edge, /import\s*\{\s*SECURITY_HEADERS\s*\}\s*from\s*['"]\.\/security-headers\.mjs['"]/);
  assert.match(edge, /SECURITY_HEADERS/);
});
