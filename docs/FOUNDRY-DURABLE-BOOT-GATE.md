# Foundry Durable Object boot gate (source review)

Observed current production exit evidence: the existing Foundry process exits
during PostgreSQL initialization with the account/project quota error. The runtime cannot infer that cause from a generic readiness failure. A terminal database quota/authentication exception during actual server bootstrap now produces a bounded, existing edge-key-authenticated startup response on the process's existing port; no normal application routes start, no provider message or connection string is logged or returned. The Worker places only this exact private signal into durable terminal hold immediately, before another start. Existing canonical
Worker and Durable Object only; no new cron, queue, container, account or
subscription. This is not a database migration or a production activation.

Existing startup behavior repeatedly scheduled recovery every 60 seconds on
failure and could also attempt a start on each public request. The new gate:
- persists a bounded pre-wake attempt before any start; concurrent public
  requests use the same existing startup promise;
- a genuine quota/auth signal results in one failed wake, immediate persistent hold and advisory public 503; unrecognized/generic failures use 60s then 300s backoff and terminal hold after three consecutive
  failed attempts. Public traffic during hold returns honest 503/no-store,
  with advisory Retry-After (900s on hold, remaining backoff otherwise).
  The hold does not expire by itself. Generic failure stays generic.
- does not write durable state for each ordinary healthy request. Does not
  re-arm idle public failures. Running-but-not-ready is not health; when
  Cloudflare's running property becomes false, polling stops immediately.
- preserves exact scheduled work deadlines including a legacy existing alarm,
  persists its in-flight claim and recovers the consumed deadline after
  interruption, and preserves newly scheduled work without repeating an
  already completed earlier deadline. A genuine pending job may retry
  automatically within the bounded gate; recovery endpoint failures also
  enter bounded backoff/hold, with no deliberate thrown retry loop.
- after hold, only the existing private POST /__edge/kick route with its
  existing probe authorization can reset and schedule work. No public
  authorization bypass, no new key, no automatic operator action. Existing
  stop route remains private; the gate never calls destroy. Do not kick or
  change credentials until the original dependency is independently recovered
  and owner authorizes the existing operation.

Cloudflare native container API documents that running is true while starting
or running and false when the process stops/fails:
https://developers.cloudflare.com/containers/api/durable-object-container/

## Validation and release boundary
`node --test tests/foundry-boot-gate.test.mjs` exercises the actual Worker and
DurableObject entrypoint with a mocked native container and durable storage.
Tests cover concurrent public requests, restart/backoff/hold, existing alarm,
authenticated kick, no healthy write/idle wake loop, real scheduled deadlines,
independent recovery failures and exact crash/concurrent scheduling. No
Cloudflare container, database, provider, credentials, or live call used.
This is mocked runtime source acceptance, not hosted acceptance or cost
measurement. Existing source release #299/#300 diagnostics/qualification
are separate. This combined review independently preserves #302's exact HTTPS-only boundary for protected access/key routes (tested with the actual Worker gate). Its signer-related ENV_NAMES additions remain with the owner #302 implementation; no extra credential forwarding is introduced before the actual secure access source is approved. Reconcile that exact owner hunk when the complete #302 is reviewed.
Do not release this candidate automatically or use it as proof of recovery.
