# Foundry release channels

Foundry has separate release artifacts. They are not one shared version number and must not be synchronized by changing one manifest to match another.

## Official MCP Registry

- Registry identity: `io.github.Noetfield-Systems/mcp-foundry`
- Manifest: [`server.json`](../server.json)
- Version: **0.2.0**
- Canonical public remote: `https://mcp.noetfield.com/mcp/foundry`
- The 0.2.0 publish/readback workflow verified the remote manifest and catalog. Preserve this version unless a genuine registry release is required.

[Official Registry v0.2.0 entry](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.Noetfield-Systems%2Fmcp-foundry/versions/0.2.0)

## OpenAI distribution package

- Package directory: [`distribution/chatgpt/package/`](../distribution/chatgpt/package/)
- Plugin manifest version: **0.2.5**
- Original package reconciliation is complete. Preserve all four original files and their exact bytes.
- Do not change the package version, regenerate the PNG, modify the submitted OAuth contracts, or resubmit the OpenAI package as part of unrelated Registry or website changes.

## Release discipline

- Registry v0.2.0 and OpenAI package v0.2.5 are independent release channels.
- Updating the application repository does not automatically publish a new Registry version or OpenAI package.
- A new Registry release requires a legitimate manifest/package change, version increment, publication, and exact remote readback.
- An OpenAI package change requires a separately justified artifact change and its own review/submission process.
- Preserve the existing Registry and OpenAI release artifacts when updating product copy, tool descriptions, examples, or application code.
