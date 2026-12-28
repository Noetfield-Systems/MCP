# founder-os package evidence — foundry-tool-interop

- Team mission: Commander: assign each team its own package, reconcile completed receipts, escalate only founder decisions
- Team lead: founder-os-head (Head Agent / Commander) — owns claim/assignment/budget/handoff/receipt; verifier independent
- Package: foundry-tool-interop — Foundry authenticated native tool interoperability
- Owner source: Noetfield-Systems/MCP#5 · Status at claim: VERIFYING
- Executed by internal Noetfield runtime `noetfield-founder-os-followup-runtime` at 2026-12-28T14:36:33.046Z. External tools are not the runtime.
- Do now (WorkBoard): Run npm test and exact workspace-context-read/agent-access fixtures on #304. Preserve selected project-only expiring scope, advisory revision/digest, no tool authority. After Foundry data/signature recovery, use one authorized native client to read exact scoped context with cross-project denial; no key sharing.
- Definition of done (WorkBoard): ○ Exact native tool contract and scoped invocation receipt; ○ Authorized selected-resource negative tests and independent tool result

## Commander opinion + next workflow (Workers AI)

Opinion: The current workflow requires testing and validation of the foundry-tool-interop package to ensure seamless native tool interoperability within Foundry.

Next workflow: 
1. Run npm test on the foundry-tool-interop package.
2. Execute exact workspace-context-read/agent-access fixtures on #304.
3. Recover Foundry data and signature using an authorized native client.
4. Read exact scoped context with cross-project denial, preserving project-only expiring scope.

Evidence required: Exact native tool contract, scoped invocation receipt, and authorized selected-resource negative tests, along with independent tool results to confirm successful interoperability and validate the definition of done.

## Live probes (this team's own check)

- none for this mission

## Owner repo readback

- Noetfield-Systems/MCP default branch `main`, open issues/PRs: 33, pushed 2026-12-28T14:35:48Z

## Assignment map (each team its own package)

- founder-os: Commander: assign each team its own package, reconcile completed receipts, escalate only founder decisions
- blocker-removal: Sweep BLOCKED packages, classify agent-solvable vs founder-only, execute the agent-solvable class
- followup: Claim stale READY packages, prompt owner coding agents, chase missing evidence
- verifier: Independently re-verify completed packages against DoD evidence; never self-verify
- payable: Payable Company OS: authority/ledger product state and next goal
- payable-ops: Payable ops: live OS status, pickup/grant path, receipts
- payable-growth: Payable growth: distribution, registry and pilot evidence surfaces
- mcp-foundry: MCP Foundry Company OS: runtime + connector product state
- foundry-runtime: Foundry runtime: live endpoints, store, deploy SHA
- foundry-connectors: Foundry connectors: catalog/connector evidence and CI
- aether: AETHER Company OS: auth/voice/missions product state
- aether-voice: AETHER voice: auth config, voice surface acceptance evidence
- aether-missions: AETHER missions: project delivery and coding boundary evidence
- sourceb: SourceB/Yare Company OS: demo, leads, proof state
- sourceb-proof: SourceB proof: demo/evidence surfaces live check
- sourceb-content: SourceB content: machine-readable/distribution surfaces check
- ventures: Venture Ops Company OS: portfolio evidence and goalkeeper state
- ventures-goalkeeper: Goalkeeper: next-goal evidence across ventures
- ventures-distribution: Distribution: registries, llms/machine-readable surfaces across ventures

## Verifier gate

Independent verifier: PR diff must be exactly this evidence file, CI checks must not fail, content hash must match the receipt. Merge only then. No fake DONE: WorkBoard DoD items beyond this evidence slice remain open on the owner issue.
