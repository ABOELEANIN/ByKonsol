# 0005. One repository, test site first, live on "go live"

- Status: Accepted
- Date: 2026-12-21 (recorded; in force since 21 Dec 2026)

## Context

Until December 2026 each deploy rebuilt the app from a base archive and about 180 patch steps. Several
people and AI threads change the app at once, and the test site uses the live database.

## Decision

All source lives in this repository. Every change goes on its own branch, passes CI, is deployed to
https://bykonsol-test.vercel.app, and reaches https://mylogistics.bykonsol.app only after the owner says
"go live", with a database backup run first. Only one change holds the test slot and one the live slot
at a time.

## Consequences

Every change is reviewable and can be rolled back to the previous production deployment. Branches are
rebased on `main` before their test build so one build carries all merged work.
