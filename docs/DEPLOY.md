# Deployment playbook — Railway, Docker, verification

## Minimum setup
1. Deploy repo `Noetfield-Systems/MCP` as Node 22 Dockerfile service.
2. Provision a dedicated PostgreSQL database/service. Configure `DATABASE_URL` privately; no password in GitHub.
3. Set `NODE_ENV=production`, `PUBLIC_URL=https://YOUR_DOMAIN`. Railway sets `PORT`.
4. Publish a public Railway service domain and verify `GET /healthz` -> `ok: true`.
5. Create a real account, import a publicly accessible GET OpenAPI operation, test it, publish and connect an **external official MCP SDK v2 client** to `/mcp/:slug`.
6. Check invocation event through server usage UI, check permissions: anonymous private tool denied, wrong user denied, invalid URL denied.
7. Configure Stripe only with real account/Price and signed webhook; test using separate Stripe sandbox then independently verify real production receipt before calling it revenue.

## Environment
`PORT` Node listen port; `DATABASE_URL` required; `PUBLIC_URL` canonical URL; `NODE_ENV` production for Secure cookie; optional `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, `STRIPE_WEBHOOK_SECRET`. Secrets stay in provider configuration. CLI `npm run check && npm test && npm start`.

## Launch honesty
A Github commit or CI green is code evidence; a successful Railway deployment is infrastructure evidence; a working external MCP invocation is product evidence; a signed Stripe event and processor/bank readback is revenue evidence. Every claim should say which class of evidence it actually has.

## Independent Agent subscriptions
Use the existing Stripe account and existing seven recurring Price IDs. Set `STRIPE_LEAD_STARTER_PRICE_ID`, `STRIPE_LEAD_PROFESSIONAL_PRICE_ID`, `STRIPE_LEAD_BUSINESS_PRICE_ID`, `STRIPE_SALES_STARTER_PRICE_ID`, `STRIPE_SALES_PROFESSIONAL_PRICE_ID`, `STRIPE_SALES_BUSINESS_PRICE_ID`, `STRIPE_COMBINED_PROFESSIONAL_PRICE_ID` in the authorized runtime environment. Do not substitute Foundry Pro's price, create replacement prices, or use live IDs with a test-mode key. Existing Foundry Pro credentials and customer identity must remain intact. Run signed checkout and subscription-event acceptance against an isolated Stripe test account before making a paid-access claim. Checkout success redirects are not settlement proof. The account-specific workspace uses live subscription state; all customer orders and outcomes require separate verified receipts.

### Agent workspace usage
Initial launch policy for each independent subscribed product: Starter 300, Professional 1,000, Business 3,000 successful operations per UTC calendar month. Combined Professional includes separate Professional allowances for Lead and Sales. Existing private run history is the usage source; atomic admission also reserves concurrent in-flight calls. Failed/expired attempts are not counted as completed. This is a provisional launch allowance, not a verified margin or full execution entitlement. Public previews, standalone service checkout and other Foundry plans are unchanged. Recalibrate against measured provider cost and real customer usage before expanding limits. No external communication or financial execution is granted by this workspace.
