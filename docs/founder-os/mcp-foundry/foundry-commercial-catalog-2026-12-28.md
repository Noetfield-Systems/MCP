# mcp-foundry package evidence — foundry-commercial-catalog

- Team mission: MCP Foundry Company OS: runtime + connector product state
- Package: foundry-commercial-catalog — Commercial catalog scoped source integration
- Owner source: Noetfield-Systems/MCP#301 · Status at claim: VERIFYING
- Executed by internal Noetfield runtime `noetfield-founder-os-followup-runtime` at 2026-12-28T13:33:16.160Z. External tools are not the runtime.
- Do now (WorkBoard): Review exact Shopify/Amazon/Meta read-only provider adapters; source draft on disabled broker, no account linking, provider calls or merge before authorized review.
- Definition of done (WorkBoard): ○ Exact source mock CI and scoped read contract; ○ Legitimate approved provider-native acceptance; no write or paid calls

## Commander opinion + next workflow (Workers AI)

Opinion: The current setup requires a thorough review of the read-only provider adapters for Shopify, Amazon, and Meta to ensure seamless integration with the foundry-commercial-catalog package.

Next workflow: 
1. Review the existing provider adapters for any potential security vulnerabilities or data exposure risks.
2. Draft a source integration plan with a disabled broker to prevent any unauthorized account linking or provider calls.
3. Conduct a mock CI test to validate the scoped read contract and ensure it meets the definition of done.

Evidence required: Documentation of the reviewed provider adapters, source integration plan, and mock CI test results to confirm legitimate approved provider-native acceptance without any write or paid calls.

## Live probes (this team's own check)

- OK https://mcp.noetfield.com/ -> 200

## Owner repo readback

- Noetfield-Systems/MCP default branch `main`, open issues/PRs: 33, pushed 2026-12-28T13:27:12Z

## Verifier gate

Independent verifier: PR diff must be exactly this evidence file, CI checks must not fail, content hash must match the receipt. Merge only then. No fake DONE: WorkBoard DoD items beyond this evidence slice remain open on the owner issue.
