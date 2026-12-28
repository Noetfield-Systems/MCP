# Design Tool Wiring — Muse UI/UX Pipeline

Registered 2026-12-28. Founder directive: the eight connected design tools are
part of the standing UI/UX pipeline for Noetfield products (AETHER, VeridCode,
Sina Founder OS, SourceA, SourceB, Noetfield App, Studio). Agents must use
them instead of hand-rolling assets or guessing at design state. Quality bar:
polished, cinematic, professional UI/animation.

This document records how each tool is connected, how agents use it, and its
verification status. It contains **no secrets**: credentials live in Muse's
Secure Vault / registered connections and are never pasted into chat, repos,
docs, or logs.

## Connection summary

All eight tools were connected on 2026-12-27 through official MCP/OAuth
routes, per the founder rule: prefer official MCP/OAuth over manually created
API keys; no paid upgrades without need; never put secrets in chat.

| Tool | Route | Connector | Verified |
| --- | --- | --- | --- |
| Figma | Official MCP/OAuth (Muse system connector) | `figma` | Connected 2026-12-27 |
| Canva | Official MCP/OAuth (Muse system connector) | `canva` | Connected 2026-12-27 |
| Runway | Official MCP/OAuth (Muse system connector) | `runway_mcp` | Connected 2026-12-27 |
| Krea | Official MCP/OAuth (Muse system connector) | `krea` | Connected 2026-12-27 |
| Adobe | Official MCP/OAuth (Muse system connector) | `adobe` | Connected 2026-12-27 |
| Framer | Official hosted MCP `https://mcp.framer.com/mcp`, OAuth 2.0 | `custom.framer` | 2026-12-27, `list_projects` OK (account empty) |
| Webflow | Official hosted MCP `https://mcp.webflow.com/mcp`, OAuth 2.0 | `custom.webflow` | 2026-12-27, `data_sites_read_tool` list_sites OK (zero sites) |
| Spline | Official hosted MCP `https://mcp.spline.design/mcp`, OAuth 2.0 | `custom.spline` | 2026-12-27, `spline_list_files` OK (zero files) |
| Rive | Official MCP is desktop-editor-only (`http://127.0.0.1:9791/mcp`) | none | **Not connectable** from Muse cloud; do not retry |

## How each connection works

### System connectors (Figma, Canva, Runway, Krea, Adobe)

These are Muse system connectors authorized by the founder via OAuth on
2026-12-27. Agents call them through their connector CLIs/docs
(`/opt/hatch/connectors/<connector>/CONNECTOR.md`). No API keys are created,
stored, or handled by agents. If a call returns an auth error, verify the
connection state first; do not ask the founder to paste keys.

### Custom connectors (Framer, Webflow, Spline)

These use each provider's official hosted MCP server with OAuth 2.0
authorization-code flow and dynamic client registration, registered through
Muse's secure credential flow (`credentials.request_api_access`). The
credential lives in the registered connection (`custom.framer`,
`custom.webflow`, `custom.spline`); local helpers obtain a surrogate via
`dynamic_credentials.py`, and Muse swaps in the real credential only on
approved requests to the registered hosts. Connector docs and helpers live
under `~/workspace/custom-connectors/custom.<provider>/`.

- **Framer** — MCP `https://mcp.framer.com/mcp`; hosts `mcp.framer.com`,
  `api.framer.com`; scope `mcp:project`. Helper:
  `python3 ~/workspace/custom-connectors/custom.framer/bin/client.py list-tools`
  and `call-tool --name <tool> --arguments-file <file>`. Allowlist blocks
  `submit_feedback`, `login`, `get_guest_claim_token`. Prefer
  `read_only_exec` for inspection and `read_docs` before writing project code
  with `exec`. Verified: `list_projects` returned an empty list 2026-12-27;
  other tools untested.
- **Webflow** — MCP `https://mcp.webflow.com/mcp`; host `mcp.webflow.com`.
  Helper sends `User-Agent: Muse/1.0` (server 403s the default Python agent).
  Allowlist blocks `data_site_restore_tool`. Each OAuth grant covers one
  workspace; reconnect to switch. Verified: list_sites returned zero sites
  2026-12-27; other tools untested.
- **Spline** — MCP `https://mcp.spline.design/mcp`; host
  `mcp.spline.design`; scopes `spline:read spline:write`. Allowlist blocks
  delete and restore-version tools. Daily MCP call caps apply by plan: batch
  work, avoid exploratory calls. Verified: `spline_list_files` returned zero
  recent files 2026-12-27; other tools untested.

Reconnect rule (all three): only when a request that carried the credential
is still rejected (401/403 after checking host/placement/scopes), re-register
with the saved details and `reconnect: true`. Never ask the founder to paste
a token, and never store one in a doc, helper, argument, env var, or log.

### Rive — not connected, by design

Rive's official MCP server runs only inside the desktop editor on the
founder's machine (`http://127.0.0.1:9791/mcp`); there is no hosted/cloud MCP.
Muse cannot connect to it. Do not propose workarounds that expose the
founder's machine. For interactive vector animation, use Spline (3D),
Runway/Krea (motion media), or code-based animation in the product repo.

## How agents use each tool in the UI/UX pipeline

Pipeline order for a UI/UX task: **inspect → design/assets → motion/3D →
build → verify live**. Pick the tool by stage, not by habit.

1. **Figma — inspect and design-to-code.** Read designs and FigJam boards
   with components, variables, libraries, and assets; generate diagrams and
   flowcharts; use Code Connect mappings; turn approved designs into code in
   the owner repo. Figma is the source of truth for layout/tokens when a
   design exists — read it before designing from scratch.
2. **Canva — brand assets at scale.** Create/edit social posts,
   presentations, posters, flyers from brand templates; generate images,
   remove backgrounds, resize and export one design into many formats (e.g. a
   week of content in one pass). Use for marketing/brand surfaces, not product
   UI source.
3. **Runway — cinematic video and audio.** Generate/edit video and images,
   create music, sound effects, and speech, upscale media, remove
   backgrounds, run saved workflows. Use for hero motion, product films,
   voice/sound design.
4. **Krea — multi-model image/video generation.** Generate images and video
   with a choice of models and run node apps. Use for concept exploration,
   style frames, and asset variants before committing to a direction.
5. **Adobe — professional finishing.** Design, combine, and edit with Adobe
   pro tools; apply brand assets and fonts. Use for final polish of print,
   PDF, and high-end visual deliverables.
6. **Framer — fast marketing sites.** Build/edit Framer projects, canvas,
   CMS, localization, and analytics via MCP. Confirm with the founder before
   publishing or deleting anything.
7. **Webflow — structured site builds.** Manage sites, pages, CMS,
   styles, and components via MCP. Confirm before publishing or deleting;
   one OAuth grant per workspace.
8. **Spline — interactive 3D.** Create/edit 3D scenes and export for web
   embedding. Batch calls (daily caps). Confirm before publishing.

Rules that apply across all eight:

- **No secrets anywhere**: not in chat, commits, docs, env vars, or logs.
  Credentials stay in the Secure Vault / registered connections.
- **Confirm before publish/delete** on Framer, Webflow, and Spline, and
  before any externally visible design change.
- **Verify before claiming**: a connected account is not proof a tool works.
  Run a harmless read first (list projects/sites/files) in a new session
  before promising output; label untested operations as untested.
- **Ship into the product**: generated assets land in the owner repo/product
  surface and are live-verified; a design file alone is not done. Merge is
  not deploy.
- **RTL/Persian**: Noetfield surfaces are bilingual; check Persian RTL
  rendering for any UI asset or layout produced with these tools.
- **Cost discipline**: no paid upgrades without a strong, precise
  justification and founder approval; prefer the connected free tiers and
  batch metered calls (Spline caps, generation credits).

## Verification status (as of 2026-12-28)

- Figma, Canva, Runway, Krea, Adobe: connected by the founder 2026-12-27 via
  official OAuth; system connectors report connected. Per-tool live reads
  should be re-verified at first use in a session.
- Framer: verified 2026-12-27 (`list_projects`, empty account).
- Webflow: verified 2026-12-27 (list_sites, zero sites).
- Spline: verified 2026-12-27 (`spline_list_files`, zero files).
- Rive: not connectable (desktop-only MCP); parked, do not retry.

## Founder intent

Design/UI/animation platforms are a standing quality bar for Noetfield:
polished, cinematic, professional UI is expected on every surface, and these
tools are how agents reach it without taking founder time. This registration
exists so every agent reads the wiring from the repo instead of relying on
chat memory.
