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

## Rendered audit — exact #150 source QA (96a87ae4)
Reviewed actual Playwright screenshots from [run 47497062267](https://github.com/Noetfield-Systems/MCP/actions/runs/47497062267), desktop dark 1440, mobile dark 390, and full homepage. This is a first-party visual review of source browser captures, not a live field-performance measurement. All 128 automated checks passed, but manual review identifies: homepage image is 14,805 pixels high; navigation to lower commercial and developer sections is too dependent on scrolling; supporting copy consumes excessive first-screen height; dense technical diagram labels and tabs remain too small; the offline/unknown gateway label can appear beside a green indicator. Corrections: compact supporting copy, section index with real existing anchors, readable technical typography, state-dependent indicator (unknown/example neutral, success green, unavailable red), mobile touch target refinements. Preserve all approved product sections and commercial CTAs. Next tests: actual live browser journeys, keyboard-only access, measured Core Web Vitals, real graph editor interactions, independent human critique.

2027-oriented benchmark backlog based on current primary sources, not speculative product claims:
- [Vercel AI SDK 7.1](https://vercel.com/blog/ai-sdk-7-1): tool concurrency limits, step errors, mid-stream recovery and model settings. Reuse existing inference and runtime; improve tool traces and interruption recovery before adding another gateway.
- [Dify Knowledge Pipeline](https://www.dify.ai/rag): retrieval testing, source metadata, traceability and reusable knowledge assets. Extend current project library with search, reader, reference citations and retrieval evaluation; no extra storage requirement by default.
- [Langflow Playground](https://docs.langflow.org/concepts-playground): interactive agent/flow trials with activity inspection. Extend actual Foundry chat/run receipts rather than mock successful execution.
- [n8n execution debugging](https://github.com/n8n-io/n8n-docs/blob/main/docs/build/understand-workflows/understand-executions/debug-executions.md): inspect and reuse previous execution data; add node-specific I/O inspector and bounded replay in existing execution system. Keyboard shortcuts, search, undo and direct graph editing follow actual capability contracts.
- Design standard: concise first impression; task-oriented product navigation; consistent component sizes; actual integration marks; no fake counts, endorsements or telemetry; theme, mobile, focus and empty/error state parity. No new paid infrastructure.
