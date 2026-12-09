# Chrome DevTools MCP — live browser-session debugging

**Integration type:** local, user-controlled MCP server for a coding agent.  
**Upstream:** Google Chrome DevTools MCP, pinned here to npm version `1.15.0`.  
**Status:** configuration pack and policy tests are in this repository; a real live-session connection still requires the local Chrome user to enable Remote Debugging and approve Chrome's consent prompt.

## What this enables

A coding agent can inspect the same Chrome session that the developer is using, including the current page state and DevTools context. This is useful when a developer has already reproduced an authenticated or stateful issue and wants the agent to inspect the selected Elements node or Network request rather than recreate the flow.

The upstream server exposes browser automation and inspection tools. Treat the complete browser profile as high-trust context: depending on the selected profile, the agent may be able to observe authenticated pages, cookies, local/session storage and other account data.

## Important architecture boundary

This is a **local stdio MCP connection between the developer's agent and Chrome DevTools MCP**. It is not a remote HTTPS MCP endpoint and is not imported into Foundry's hosted External MCP engine.

Foundry's existing External MCP engine remains remote HTTPS Streamable HTTP, read-only by default, and tenant-scoped. Do not add a second browser runtime, scheduler, credential store or remote debugging proxy to Foundry. Use the existing MCP Doctor, Verification Lab and Integration Passport for Foundry-owned integration evidence; use this local pack for browser-session debugging in the developer's existing coding agent.

## Install — automatic connection (Chrome 144+)

1. Update Chrome Stable to version 144 or later.
2. Open `chrome://inspect/#remote-debugging`.
3. Enable Remote Debugging. This is an explicit local setting.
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

## Privacy defaults

The generated config includes:

- `--redact-network-headers` to redact sensitive network headers supported by the upstream server.
- `--no-usage-statistics` to opt out of upstream usage statistics.
- `--no-performance-crux` to prevent performance trace URLs from being sent to CrUX.
- No `--allow-unrestricted-paths`; local file access remains subject to MCP workspace roots and upstream restrictions.
- No `--headless` in auto-connect mode; this must attach to the developer's existing visible Chrome session.

Header redaction is not a guarantee that all page content or response bodies are non-sensitive. Do not ask an agent to copy cookies, authorization headers, passwords, payment details, private customer data or full response bodies into prompts, logs or repository artifacts.

## Debugging workflow

1. Reproduce the issue manually in the intended Chrome tab.
2. In DevTools Elements, select the failing element; or in Network, select the failing request.
3. Ask the connected coding agent to explain the observed failure using the selected context.
4. Require the agent to distinguish observed facts from hypotheses and identify the relevant page, request status, console error and source location without exposing secrets.
5. Apply the code change in the existing repository/worktree.
6. Re-run the relevant automated test and the original browser journey.
7. Capture a redacted evidence summary: repository SHA, test command, route, browser version, observed error class, fix, retest result and known limitations. Do not store HAR files, cookies, full headers or authenticated response bodies by default.

## Acceptance checklist

A live-session integration is accepted only when all of the following are observed:

- [ ] Chrome 144+ has Remote Debugging enabled.
- [ ] The local agent starts the pinned Chrome DevTools MCP server successfully.
- [ ] Chrome's explicit consent prompt is shown and approved by the user.
- [ ] The agent can list the active pages and inspect the selected Elements node or Network request.
- [ ] A deliberately reproduced, non-sensitive test failure is correctly diagnosed.
- [ ] The agent makes a bounded code change in the intended worktree.
- [ ] The relevant automated test and the same browser journey pass after the change.
- [ ] Evidence is recorded without session secrets or private payloads.

A passing unit test for the config generator is not proof of a live browser connection. A successful browser inspection is not proof that a code fix is correct; the post-fix retest is required. Chrome's consent prompt is an intentional user-controlled security boundary, not an automated test failure.

## Official references

- [Chrome DevTools MCP live-session announcement](https://developer.chrome.com/blog/chrome-devtools-mcp-debug-your-browser-session)
- [Chrome DevTools MCP configuration](https://developer.chrome.com/docs/devtools/agents/get-started/configuration/)
- [Connect to a running Chrome instance](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/main/docs/advanced-usage.md#connecting-to-a-running-chrome-instance)
- [Chrome DevTools MCP repository](https://github.com/ChromeDevTools/chrome-devtools-mcp)
