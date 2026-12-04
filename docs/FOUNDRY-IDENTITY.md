# Foundry identity
Shared account/session for Studio, Judge.me and inbound MCP authorization. Existing password accounts remain intact. Chrome forms use stable names, username/current-password/new-password, show password, and Judge.me native POST + 303 same-page continuation. Google and GitHub buttons appear only when the corresponding runtime variables are present; live login needs authorized provider apps.

Provider dashboards: https://console.cloud.google.com/auth/clients and https://github.com/settings/developers (organization-owned OAuth app preferred where available). Web callbacks:
- https://mcp-foundry-web-production.up.railway.app/api/auth/social/google/callback
- https://mcp-foundry-web-production.up.railway.app/api/auth/social/github/callback

Runtime variables: FOUNDRY_GOOGLE_CLIENT_ID, FOUNDRY_GOOGLE_CLIENT_SECRET, FOUNDRY_GITHUB_CLIENT_ID, FOUNDRY_GITHUB_CLIENT_SECRET. Never commit values. Existing provider registration must be recovered before creating another. No new server, paid auth vendor or DB. Social flows use one-use browser-bound state, PKCE, HTTPS provider APIs and verified identity. Existing email accounts must sign in and explicitly link in /account.html; no automatic merge based on email. Provider-only accounts can set a backup password there. Email magic links/reset and passkeys are separate pending features requiring a real sender or supported identity provider. Verify actual Chrome password manager prompt manually (browser settings affect it); Playwright verifies markup and navigation, not native password UI.
