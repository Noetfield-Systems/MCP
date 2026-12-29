import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { CONTENT_SECURITY_POLICY, SECURITY_HEADERS } from '../src/security-headers.mjs';

test('CSP has no unsafe-inline and no Google Fonts; HSTS + COOP present', () => {
  assert.ok(!CONTENT_SECURITY_POLICY.includes('unsafe-inline'));
  assert.ok(!CONTENT_SECURITY_POLICY.includes('fonts.googleapis.com'));
  assert.ok(!CONTENT_SECURITY_POLICY.includes('fonts.gstatic.com'));
  assert.match(CONTENT_SECURITY_POLICY, /style-src 'self'(;|$)/);
  assert.match(CONTENT_SECURITY_POLICY, /style-src-attr 'none'/);
  assert.match(CONTENT_SECURITY_POLICY, /font-src 'self'(;|$)/);
  assert.match(SECURITY_HEADERS['Strict-Transport-Security'], /^max-age=31536000; includeSubDomains$/);
  assert.equal(SECURITY_HEADERS['Cross-Origin-Opener-Policy'], 'same-origin');
});

test('served pages need no inline styles or third-party fonts', () => {
  const pages = readdirSync(new URL('../public/', import.meta.url)).filter((f) => f.endsWith('.html'));
  assert.ok(pages.length > 20);
  const cspCss = readFileSync(new URL('../public/csp.css', import.meta.url), 'utf8');
  for (const page of pages) {
    const html = readFileSync(new URL(`../public/${page}`, import.meta.url), 'utf8');
    assert.ok(!/\sstyle="/.test(html), `${page}: inline style attribute remains`);
    assert.ok(!/<style[\s>]/.test(html), `${page}: <style> block remains`);
    assert.ok(!html.includes('fonts.googleapis.com') && !html.includes('fonts.gstatic.com'),
      `${page}: Google Fonts reference remains`);
    for (const cls of html.matchAll(/\bcsp-s\d+\b/g)) {
      assert.ok(cspCss.includes(`.${cls[0]}.${cls[0]}{`), `${page}: ${cls[0]} missing from csp.css`);
    }
    if (/\bcsp-s\d+\b/.test(html)) assert.ok(html.includes('/csp.css'), `${page}: csp.css not linked`);
  }
  const operator = readFileSync(new URL('../public/operator.js', import.meta.url), 'utf8');
  assert.ok(!operator.includes('style="'), 'operator.js: inline style in generated HTML remains');
});

test('server and commerce edge use the shared headers, not copies', () => {
  const server = readFileSync(new URL('../src/server.mjs', import.meta.url), 'utf8');
  const edge = readFileSync(new URL('../src/commerce-edge.mjs', import.meta.url), 'utf8');
  for (const [name, source] of [['server.mjs', server], ['commerce-edge.mjs', edge]]) {
    assert.ok(source.includes('security-headers.mjs'), `${name}: does not import shared headers`);
    assert.ok(!source.includes('unsafe-inline'), `${name}: unsafe-inline remains`);
    assert.ok(!source.includes('fonts.g'), `${name}: Google Fonts remains`);
  }
});
