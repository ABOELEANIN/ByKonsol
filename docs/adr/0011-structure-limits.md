# 0011. Limits on function size and on queries outside the data layer

Status: accepted, 2026-12-22

## Context

The feature folders (0002) and the data-access rule (0006) hold in ESLint. Two weaknesses are invisible to those rules:

- Large files were split by moving parts to other files. Some of those parts are still one function of several hundred lines with
  dozens of state variables, which is hard to test and to change.
- API routes get a table from a data folder (`usersTable(db)`) and build the query themselves. The rule is followed in form: a
  database change still touches the route.

## Decision

`npm run structure:check` runs in CI. It counts functions of more than 300 lines, and calls of table handles and of
`callRpc` outside `data/`. The agreed numbers are in `scripts/structure-baseline.json`. A new one, or one that grew, fails the check.

When work touches such a function, take a part out: pure rules to `lib/` with a unit test, state to a smaller hook in `hooks/`,
queries to a named function in `data/`. Then run `npm run structure:update`.

Since 23 December 2026 the same check counts, for each file, how far its functions go over a complexity of 10 (ESLint's count of
branches), and `npm run duplicates:check` fails when more than 2% of the lines in `src/` are copies (`.jscpd.json`; 2.99% at the
start of the programme).

Since 24 December 2026 the limit is 150 lines, because no function is longer any more. A function of more than 100 lines
needs its own reason in `scripts/long-functions.json`: why it reads better whole. The check fails when a reason is missing and when
a reason is left behind. Good reasons are one form with one save, a screen that only puts components together, or steps that share
one state. "It was always so" is not a reason: then a row, a table or a set of actions can be taken out.

## Consequences

The numbers only go down. The first target (no function over 300 lines, no query outside `data/`) was reached on
23 December 2026.
