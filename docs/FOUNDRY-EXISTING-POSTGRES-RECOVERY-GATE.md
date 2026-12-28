# Foundry existing PostgreSQL recovery evidence gate (source review only)

The canonical Cloudflare Worker currently cannot start because its existing
legacy PostgreSQL connection rejects the account/project quota. The December
5 Cloudflare R2 backup is historical, not current authority: 57 tables/692
rows, versus later evidence 59/718. Do not restore it into the active database,
reconstruct missing records, make an empty database authoritative, or start
a second writer. No legacy provider work, new service, subscription, credentials,
account change, or production migration is authorized by this source.

The new pure `src/foundry-recovery-evidence.mjs` consumes independently signed
evidence from three separately configured owner-trusted authorities. This is
a fail-closed qualification component, **not** a new runtime, migration,
producer or activation mechanism. It never connects to a database or R2, never
wakes/retries, and always returns `cutoverAuthorized:false,writeEnabled:false`.
The current production owner and protected release controls remain unchanged.

## Existing-compatible evidence, before any restoration
1. Locate the existing authorized Cloudflare/Supabase PostgreSQL target's exact
   account/project/database ID, quotas/availability, scope and isolation. A
   Cloudflare connection proxy alone does not prove persistent PostgreSQL.
   The inactive Noetfield Systems Supabase project is NOT established as
   Foundry's target; another product's database must not be repurposed.
2. Use the existing owner migration and backup authority; never read a raw
   production DSN or credential into chat/CI. Obtain exact current source
   writer lineage, owner-approved fence and immutable source watermark.
   The source must have zero active writers at the final sealed export.
3. Use the actual PostgreSQL catalog and disposable restore script
   `scripts/isolated-postgres-restore-drill.mjs` for compatibility. For
   owner-approved fresh data, record all application tables in sorted order,
   exact row counts, and deterministic SHA-256 row inventories (sorted row
   canonical bytes or hashes, retaining multiplicity; pin algorithm on both
   readers). Record every sequence name, exact integer value and is_called
   state, and aggregate SHA-256 fingerprints of the original persisted
   credential records; no raw row data, hash fragments or tokens in reports.
   Verify same encryption key possession independently under an owner-specific
   ephemeral challenge; matching opaque proof digest only, never key material.
   Current module compares these signed inventory fields; it does not itself
   collect or prove their contents. Existing owner producers must implement
   or map exact SQL/crypto canonicalization and independently sign; do not
   substitute caller-supplied metadata. Do not rerun the historical migration.
4. Archive the fenced export in the existing approved private R2 bucket and
   obtain complete exact archive bytes SHA-256 and size, source evidence
   digest, prefix and watermark. Restore only to the exact existing isolated
   separately fenced owner-approved target, then independently reread all
   inventories and sign. Existing source/target owner keys must be distinct;
   no copied key, new secret or permission is provisioned by this code.
5. Use the latest true readback as minimum timestamp; December 13 live
   qualification is not a fresh data export. Reject 57/692, stale, missing
   identity, missing credential/sequence inventory, cross-owner, mismatched
   archive, unverified signer or second-writer cases. The 59/718 floor is a
   conservative no-data-loss gate from historical evidence; legitimately
   deleted data needs a separately reviewed current authoritative reconciliation,
   not lowering this threshold to accept an older archive. Age limit is
   owner-configured, bounded to one hour because source/target proof is a
   single fenced handoff session. A stale receipt cannot authorize retry.
6. A successful non-mutating qualification still needs existing protected
   owner release approval, actual source/target schema, auth/account/session,
   grants, encrypted credentials and application acceptance, and exact
   single-writer handoff/readback. Stop on uncertainty; keep existing authority
   sealed rather than introducing parallel writers. No startup fallback.

## Test truth
`node --test tests/foundry-recovery-evidence.test.mjs` exercises actual
source with locally generated synthetic Ed25519 keys, valid and forged
receipts, same-signer rejection, exact scope/fence and time, historical
57/692 rejection, row/sequence/credential mismatches, quota classification.
No real PostgreSQL is accessed. Existing disposable PostgreSQL backup/restore
workflow remains the source-owned real compatibility test; it was not
executed here (local PostgreSQL binaries absent). It must be extended by the
actual owner producer with real isolated inventory readback before integration;
standalone test success does not qualify a target, archive, runtime or release.

The sanitized boot-classification helper is intended for integration with
the existing owner boot diagnostic path, not a new retry worker. It returns
only finite status/retry/fallback flags. The actual current runtime is
unchanged and unavailable.
