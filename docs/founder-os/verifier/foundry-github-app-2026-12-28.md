# verifier package evidence — foundry-github-app

- Team mission: Independently re-verify completed packages against DoD evidence; never self-verify
- Package: foundry-github-app — Owner-scoped selected-repository GitHub App read connector
- Owner source: Noetfield-Systems/MCP#297 · Status at claim: VERIFYING
- Executed by internal Noetfield runtime `noetfield-founder-os-followup-runtime` at 2026-12-28T14:33:43.338Z. External tools are not the runtime.
- Do now (WorkBoard): Verify source-only draft and existing owner broker's selected-repo read authority; no credentials transferred or connector auto-commissioning.
- Definition of done (WorkBoard): ○ Exact scoped App installation/consent readback; ○ No write/admin scope; source receipt persisted

## Commander opinion + next workflow (Workers AI)

Opinion: The current setup requires verification of the source-only draft and existing owner broker's selected-repo read authority to ensure secure and authorized access.

Next workflow: 
1. Review the GitHub App's permissions and scopes to confirm read-only access.
2. Verify the owner's selected repository read authority.
3. Confirm the App installation and consent readback without write/admin scope.

Evidence required: Exact scoped App installation/consent readback and source receipt persisted, confirming the GitHub App's read-only access to the selected repository.

## Live probes (this team's own check)

- none for this mission

## Owner repo readback

- Noetfield-Systems/MCP default branch `main`, open issues/PRs: 33, pushed 2026-12-28T13:52:38Z

## Verifier gate

Independent verifier: PR diff must be exactly this evidence file, CI checks must not fail, content hash must match the receipt. Merge only then. No fake DONE: WorkBoard DoD items beyond this evidence slice remain open on the owner issue.
