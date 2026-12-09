# Chrome DevTools MCP — live browser-session debugging

**Integration type:** local, user-controlled MCP server for a coding agent.  
**Upstream:** Google Chrome DevTools MCP, pinned to npm version `1.16.0` (released 9 December 2026).  
**Status:** configuration pack and isolated browser E2E are maintained in this repository; connecting to a developer's real Chrome profile still requires local Remote Debugging enablement and Chrome's consent prompt.

## What this enables

A coding agent can inspect and debug the developer's active Chrome session, including the current page, selected Elements node and selected Network request. The upstream server exposes browser automation, accessibility snapshots, network inspection, console diagnostics, performance tooling and DevTools comment threads.

The complete connected browser profile is high-trust context. Depending on the profile, the agent can observe authenticated pages, cookies, local/session storage and other account data. Connect only an agent trusted with that browser profile.

## 1.16.0 capabilities enabled by this integration

- **Element-scoped accessibility snapshots:** `take_snapshot` accepts a CSS selector and returns the accessibility subtree for the first matching main-frame element. Use this for targeted DOM/a11y diagnosis instead of repeatedly transferring the whole page tree.
- **DevTools comments:** the comments tools are enabled by default upstream and explicitly retained with `--devtools-comments` in this integration. They support retrieving review threads and replying/resolving them.
- **Honest CLI timeout handling:** the CLI now has a separate `--rpc-timeout`. A tool's own `--timeout` does not extend the CLI wait. The isolated E2E runner uses `--rpc-timeout=120s` so its process wait and the MCP RPC wait are aligned.
- **Reliability fixes:** 1.16.0 includes navigation-document detection and cancelled evaluation handling fixes, plus extension timeout and browser log lifecycle fixes.

DevTools comment workflows require a headed Chrome **M159 or later**. The standard auto-connect setup requires Chrome 144 or later. Therefore, the isolated headless CI run validates the 1.16.0 server and accessibility/network inspection, but does not claim to validate live UI comment threads.

## Architecture boundary

This is a **local stdio MCP connection between the developer's agent and Chrome DevTools MCP**. It is not a remote HTTPS MCP endpoint and is not imported into Foundry's hosted External MCP engine.

Foundry's existing External MCP engine remains remote HTTPS Streamable HTTP, read-only by default, and tenant-scoped. Do not add a second browser runtime, scheduler, credential store or remote debugging proxy to Foundry. Use the existing MCP Doctor, Verification Lab and Integration Passport for Foundry-owned integration evidence; use this local pack for browser-session debugging in the developer's existing coding agent.

## Install — automatic connection (Chrome 144+)

1. Update Chrome Stable to version 144 or later (M159+ if you need DevTools comment threads).
2. Open `chrome://inspect/#remote-debugging`.
3. Enable Remote Debugging.
4. Generate the agent configuration:

   ```bash
   node scripts/chrome-devtools-mcp-config.mjs
   ```

5. Copy the returned `mcpServers.chrome-devtools` entry into the local MCP configuration of the coding agent.
6. Restart/reload the agent. When it requests the connection, read Chrome's prompt and click **Allow** only if the requesting agent is trusted.
7. Chrome displays an automation-control banner while the debugging connection is active.

The checked-in ready-to-copy JSON is [examples/chrome-devtools-mcp.json](../examples/chrome-devtools-mcp.json).

## Install — manual loopback connection

Use this mode only when automatic connection is unavailable. Start Chrome with a dedicated, non-default profile and a loopback-only debugging port, then generate the config:

```bash
node scripts/chrome-devtools-mcp-config.mjs --mode browser-url --browser-url http://127.0.0.1:9222
```

The generator rejects non-loopback hosts, HTTPS endpoints, credentials, paths, query strings and fragments. Never expose the Chrome DevTools debugging port to a LAN, public interface, tunnel or internet-facing service.

## DevTools review and comment workflow (Chrome M159+)

1. Reproduce the issue in the intended Chrome tab.
2. Use `list_pages` to identify its `pageId`.
3. Call `open_devtools` before using comment or reveal tools.
4. For a selected DOM element, take a fresh `take_snapshot`; use its `uid` with `reveal_in_devtools`. For a selected Network request, call `get_network_request` without a `reqid`, then reveal the selected request.
5. Retrieve review threads with `get_devtools_comments`. When waiting for additional comments, poll with a bounded timeout. Do not run duplicate watchers for the same page or concurrently consume the same pending thread stream.
6. Reply and resolve a thread with `resolve_devtools_comment` only after addressing the requested change or explaining why no change is needed.
7. Apply code changes in the existing project worktree and run the original browser journey plus its automated tests.

If the connected Chrome reports that DevTools comments are unsupported, stop the comment workflow and upgrade Chrome to M159+; do not treat a failed comment request as a ready-for-review state.

## Privacy defaults

The generated config includes:

- `--redact-network-headers` to redact sensitive network headers supported by the upstream server.
- `--no-usage-statistics` to opt out of upstream usage statistics.
- `--no-performance-crux` to prevent performance trace URLs from being sent to CrUX.
- `--devtools-comments` to make the review-comment capability explicit in the generated configuration.
- No `--allow-unrestricted-paths`; local file access remains subject to MCP workspace roots and upstream restrictions.
- No `--experimental-devtools`; this separate experimental mode exposes the DevTools UI, including Console JavaScript evaluation, and is not needed for the standard workflow.
- No `--headless` in auto-connect mode; this must attach to the developer's existing visible Chrome session.

Header redaction is not a guarantee that all page content or response bodies are non-sensitive. Do not ask an agent to copy cookies, authorization headers, passwords, payment details, private customer data or full response bodies into prompts, logs or repository artifacts.

## Debugging workflow

1. Reproduce the issue manually in the intended Chrome tab.
2. Inspect the selected element or Network request in DevTools.
3. Use a selector-scoped accessibility snapshot for the smallest relevant subtree; use a full snapshot only when context is required.
4. Require the agent to distinguish observed facts from hypotheses and identify the relevant page, request status, console error and source location without exposing secrets.
5. Apply the code change in the existing repository/worktree.
6. Re-run the relevant automated test and the original browser journey.
7. Capture a redacted evidence summary: repository SHA, test command, route, browser version, observed error class, fix, retest result and known limitations. Do not store HAR files, cookies, full headers or authenticated response bodies by default.

## Acceptance checklist

- [ ] Chrome 144+ has Remote Debugging enabled (M159+ for DevTools comments).
- [ ] The local agent starts the pinned 1.16.0 server successfully.
- [ ] Chrome's explicit consent prompt is shown and approved by the user.
- [ ] The agent can list active pages and inspect the selected Elements node or Network request.
- [ ] Full and selector-scoped accessibility snapshots return the expected content.
- [ ] On Chrome M159+, DevTools comment threads can be retrieved and resolved.
- [ ] A deliberately reproduced, non-sensitive test failure is correctly diagnosed.
- [ ] The agent makes a bounded code change in the intended worktree.
- [ ] The relevant automated test and the same browser journey pass after the change.
- [ ] Evidence is recorded without session secrets or private payloads.

A passing unit test or isolated browser run is not proof of a live connection to the developer's authenticated Chrome profile. The explicit Chrome consent prompt remains a user-controlled security boundary.

## Official references

- [Chrome DevTools MCP 1.16.0 release](https://github.com/ChromeDevTools/chrome-devtools-mcp/releases/tag/chrome-devtools-mcp-v1.16.0)
- [Chrome DevTools MCP live-session announcement](https://developer.chrome.com/blog/chrome-devtools-mcp-debug-your-browser-session)
- [Chrome DevTools MCP configuration](https://developer.chrome.com/docs/devtools/agents/get-started/configuration/)
- [Chrome DevTools MCP tool reference](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/chrome-devtools-mcp-v1.16.0/docs/tool-reference.md)
- [Connect to a running Chrome instance](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/chrome-devtools-mcp-v1.16.0/docs/advanced-usage.md#connecting-to-a-running-chrome-instance)
