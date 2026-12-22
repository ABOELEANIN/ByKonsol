# 0009. Deploy lanes in the database, and a release train

- Status: Accepted
- Date: 2026-12-22

## Context

[ADR 0005](0005-test-site-then-go-live.md) allowed one live slot and one test slot, handed out by a coordinator in messages. A
thread waited minutes for a message, database changes and code deploys waited for each other although they do not touch the same
thing, and every change had its own backup and its own deploy.

## Decision

Threads take turns by themselves with a lock in the live database (`ops.deploy_lock`): the lanes `DB`, `PROD` and `TEST` run side by
side, one thread at a time in each, first come, first served, with a time limit. Merged changes go live together: one backup and one
production deploy ship everything on `main`. The steps are in [`docs/deploy-lanes.md`](../deploy-lanes.md).

This replaces the slots of ADR 0005. The rest of it stays: a change reaches `main` and production only after the owner says "go
live", with a backup first.

## Consequences

Waiting takes as long as the work before you, not longer. The lock is an agreement: the database does not stop a thread that
ignores it, but a migration applied without the `DB` lane makes the last backup invalid. A rollback of a train takes back every
change on it, so trains stay small when threads ship as soon as they merge.
