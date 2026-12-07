# MCP Foundry — Design Engineering Contract

Status: product-scoped implementation of Founder order, 2026-12-07. This contract is not a new release gate.

## Identity and authority
Golden Atelier is the Founder-approved default; preserve the exact historical materials in [baseline](docs/FOUNDER-VISUAL-BASELINE.md). Nocturne is retired; Carbon remains optional, as do Porcelain, Verdigris and Mist. Do not generalize Foundry's palette to other brands. Preserve the limited approved lavender accents. Source: public/design-system-tokens.json (catalog), public/foundry-shell.css (effective shared materials), public/ui-system.css and public/frontier-workspace-system.css (component and workspace contracts). Actual computed CSS wins when catalog and rendering disagree; record discrepancies instead of changing the baseline.

## Portable tokens and components
The existing catalog remains the source of exported design values. The DTCG export adapter translates it without changing runtime themes or maintaining a second palette. See https://www.designtokens.org/tr/2025.10/format/ (Community Group format, not a W3C Recommendation). Reuse existing semantic roles, shell, forms, app rail, buttons and operational states. Use native HTML semantics, visible focus, reduced motion, responsive reflow and WCAG 2.2 AA as the design target (https://www.w3.org/TR/WCAG22/). Never assert compliance without testing.

## UX and implementation
Public product: explain API-to-MCP-to-execution with evidence; prioritize build, connect and documentation paths. Workspace: prioritize real operation, results, errors and recovery over promotional artwork. Keep API/auth/billing and tenant contracts, routes, event listeners and form IDs. Preserve existing signup, checkout and customer operations. No new backend, paid tool or duplicated repo. Loading, empty, error, success, permission and reconnect states must represent actual source state; distinguish examples from real executions.

## Design workflow
ChatGPT coordinates existing owner roles: UX researcher (observed customer friction), creative director (brand fidelity), product designer (task flow/states), frontend engineer (existing source), design-system maintainer (tokens/components), independent visual verifier (browser evidence), commercial UX owner (activation/checkout/retention). Use Figma for editable structure or design-to-code, Lovable/MagicPath/Stitch/v0 for bounded prototypes when useful, ImageGen for original assets only when needed. Export portable artifacts; tools never own the source of truth. No automatic subscription purchase. Use existing Founder OS and Engineering Atlas task/evidence records.

## Acceptance
Reuse scripts/platform-design-qa.mjs and scripts/live-browser.mjs. Capture 1440x900, 768x1024 and 390x844 plus 320px reflow; record source SHA, URL, viewport, theme, screenshot, test outcome and limitations. Test real navigation, focus/keyboard, forms and signup/checkout using authorized non-destructive journeys. Fixture results are not production receipts. Independent critique and bounded fixes; no invented quality score. Maintain existing release checks without additional commercial gates. Track first-value success, time, completion, and actual conversion where measured; unknown remains unknown.

## Reference patterns
Linear (https://linear.app/): human-agent activity and context; apply to workflow execution timeline, not copied layout. Vercel (https://vercel.com/design): shared design principles and Geist resource architecture; apply to consistent developer components, not cloned branding. References are public documentation observations, not independent visual comparisons. Record captured visual evidence before declaring visual parity.
