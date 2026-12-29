// Single source for response security headers (Express app + commerce edge).
// CSP hardening: no 'unsafe-inline' styles, no Google Fonts. Former inline
// styles/<style> blocks live in public/csp.css; fonts are system stack.
// HSTS is safe here: mcp.noetfield.com is HTTPS-only at the Cloudflare edge
// (plain HTTP is rejected in cloudflare-runtime.mjs). COOP same-origin is
// safe: no window.open/postMessage popup flows exist in public JS
// (OAuth uses top-level redirects). No preload: that is a separate,
// hard-to-reverse founder decision.
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "style-src-attr 'none'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
].join('; ');

export const SECURITY_HEADERS = Object.freeze({
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
});

export function applySecurityHeaders(res) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
}
