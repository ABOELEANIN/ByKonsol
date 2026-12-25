# 0016. A workflow applies database changes

- Status: Accepted
- Date: 2026-12-23, changed 2026-12-25: deleting no longer needs a separate yes from the owner

## Context

Threads changed the live database through a connection that asks the owner to confirm many statements, within 60 seconds. When the
owner was away, the change failed and the `DB` lane stood still.

## Decision

The `db-change` workflow applies migration files that are merged to `main`. It runs in the backup repository, which already has the
address of the database, so there is no second copy of that secret. `scripts/db/apply-live.mjs` holds the rules: the thread has the
`DB` lane, and a fresh backup exists when a file rewrites or deletes data. Only the owner's
account can start it. The steps are in [`docs/deploy-lanes.md`](../deploy-lanes.md).

This changes [ADR 0009](0009-deploy-lanes.md) in one point: a pull request with a migration merges just before the database change,
not after it.

## Consequences

The database gets exactly the reviewed file, and the repository and the live database agree from the first minute. Whoever can
merge to `main` can change the live database. The logs are public, so they show an error code and a line, and the full text has to
come from a test database.
