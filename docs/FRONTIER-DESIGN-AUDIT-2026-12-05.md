# Frontier design audit — 2026-12-05

Basis: Founder-provided screenshot of #149 live homepage; source inspection; current Vercel Platform, Composio toolkits, Glama and React Flow example pages. This is a critical first-party review, not a completed independent accessibility/performance audit.

| Finding | Severity | Treatment / evidence still required |
|---|---|---|
| Hero repeats abstract infrastructure language; product promise takes too long to understand | High | Stronger headline, explicit APIs → MCP → agents copy; verify first-screen comprehension in rendered desktop/mobile review |
| Architecture dominates but workbench illustrates only one example | High | Three selectable API starter examples with matching real template identifiers and Studio links; browser interaction checks, no invented live data |
| Visual flow previously flattened actual dependency structure | High | Dependency projection, parallel lanes, guard edges, node selection, zoom/fit, existing inspector and real receipts; test actual authenticated graph with saved workflow |
| Brand/logo coverage incomplete and uneven | Medium | Preserve existing local marks; client selection, developer and commerce paths extended in #150; remaining official assets (Judge.me, VS Code) not acquired |
| Product cards still mix illustration with actual functionality | Medium | Clear preview language and links; next pass replace illustrative panels with bounded interactive product demos where actual backing exists |
| Platform-wide hierarchy and editor density uneven | High | Preserve approved baseline; next prioritize dedicated Agent/Knowledge editor, searchable integration details, command palette and consistent empty/loading/error states |
| Production visual run previously 127/128 due to HTTP 429; managed inference and full browser acceptance previously failed | High | Recheck latest backend releases independently; no relaxation of production controls; use genuine live readback |
| Performance/UX scale not measured | High | Record real Lighthouse and Core Web Vitals measurements, keyboard-only flow, contrast, reduced motion, focus visibility, 390/768/1440 screenshots and checkout journey; targets not claims |

Release criteria: visual review against #149, exact-head tests, deployment receipt, real authenticated journeys and transparent unresolved findings. Keep commercial flows available. Do not describe the release as complete frontier parity until evidence exists.

Sources: https://vercel.com/platform ; https://composio.dev/toolkits ; https://glama.ai/ ; https://reactflow.dev/examples . The visual design is independent, not a copy of competitor assets.
