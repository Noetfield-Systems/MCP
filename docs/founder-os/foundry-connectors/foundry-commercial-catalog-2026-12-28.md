# foundry-connectors package evidence — foundry-commercial-catalog

- Team mission: Foundry connectors: catalog/connector evidence and CI
- Package: foundry-commercial-catalog — Commercial catalog scoped source integration
- Owner source: Noetfield-Systems/MCP#301 · Status at claim: VERIFYING
- Executed by internal Noetfield runtime `noetfield-founder-os-followup-runtime` at 2026-12-28T13:26:02.949Z. External tools are not the runtime.
- Do now (WorkBoard): Review exact Shopify/Amazon/Meta read-only provider adapters; source draft on disabled broker, no account linking, provider calls or merge before authorized review.
- Definition of done (WorkBoard): ○ Exact source mock CI and scoped read contract; ○ Legitimate approved provider-native acceptance; no write or paid calls

## Commander opinion + next workflow (Workers AI)

Opinion: The current setup requires a thorough review of the read-only provider adapters for Shopify, Amazon, and Meta to ensure seamless integration with the foundry-commercial-catalog package.

Next workflow: 
1. Review the existing read-only provider adapters for Shopify, Amazon, and Meta.
2. Create a source draft on a disabled broker without account linking or provider calls.
3. Perform a mock CI test to validate the scoped read contract.
4. Obtain legitimate approved provider-native acceptance.

Evidence required: Documentation of the reviewed provider adapters, successful source draft creation, and mock CI test results, as well as confirmation of provider-native acceptance.

## Live probes (this team's own check)

- OK https://mcp.noetfield.com/ -> 200

## Owner repo readback

- Noetfield-Systems/MCP default branch `main`, open issues/PRs: 33, pushed 2026-12-28T13:11:07Z

## Verifier gate

Independent verifier: PR diff must be exactly this evidence file, CI checks must not fail, content hash must match the receipt. Merge only then. No fake DONE: WorkBoard DoD items beyond this evidence slice remain open on the owner issue.
