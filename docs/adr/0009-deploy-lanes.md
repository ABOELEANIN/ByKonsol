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

Changed on 23 December 2026, after a thread that was not ready held the `DB` lane while others waited: a lane is free 10 minutes
after it was last kept (was up to 60), the `DB` lane asks for a recorded passing run on the test site, one backup serves 3 hours of changes (was 30 minutes, until the next
change), and a report is kept of
every day.

## Consequences

Waiting takes as long as the work before you, not longer. The lock is an agreement: the database does not stop a thread that
ignores it, but a migration applied without the `DB` lane makes the last backup invalid. A rollback of a train takes back every
change on it, so trains stay small when threads ship as soon as they merge.
