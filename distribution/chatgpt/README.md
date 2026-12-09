# Foundry — OpenAI submission archive v0.2.5

This directory mirrors the four original files in the recovered submitted archive, `foundry-0.2.5-preserve-connections.zip` (23,550 bytes). The original archive SHA-256 is `c49d6f116d0705bfa93ba6151ff771e90a575933044c9b1a90808854651fe344`. The recorded December 6, 2026 submission was in review. Repository reconciliation does not modify the submitted artifact, restart review, or establish approval. MCP Registry v0.2.0 is a separate release channel.

## Exact package contents

| Path | SHA-256 |
| --- | --- |
| plugin.json | 8f7174b987136e47bac8df8d32244e97ec3c4762b76d15874bb225c4eff7c37f |
| mcp.json | 8fbab820369ea79e6a8ea3e731f11d23a1c21bceaf962474170d031ad58a0471 |
| assets/foundry.png | 5982b3036566bee7bfd02c145f5ea1173562ad5faea60b856ae3e4db1064adb2 |
| skills/foundry-operations/SKILL.md | f3df7964c0595285a4a12bd31385a6bd9c435fca773bea587cd17da931ddeb00 |

Both MCP declarations use Streamable HTTP and OAuth dynamic client registration. Foundry: `https://mcp.noetfield.com/mcp/authorized`, scopes `builder:read builder:write managed:invoke`, five positive and three negative review cases. Google Workspace: `https://mcp.noetfield.com/mcp/google-workspace`, scope `google-workspace:read`, five positive and three negative review cases. Each has its own exact authorization, token and registration URLs in mcp.json. The public builder plugin is not the standalone upstream execution runtime; Google Workspace requires separate provider consent and review.

## Reproducible file verification and packaging

From the repository root:

```sh
python3 distribution/chatgpt/verify-package.py
```

To create a local comparison package with all four members at the archive root, use:

```sh
cd distribution/chatgpt/package
zip /tmp/foundry-0.2.5-reconciled.zip plugin.json mcp.json assets/foundry.png skills/foundry-operations/SKILL.md
cd ../../..
python3 distribution/chatgpt/verify-package.py /tmp/foundry-0.2.5-reconciled.zip
```

A newly packed ZIP can differ in container metadata and compression, even when every member matches. Preserve the original ZIP separately as the authoritative submitted archive. Do not upload the comparison package to OpenAI or publish a new Registry release as part of reconciliation.
