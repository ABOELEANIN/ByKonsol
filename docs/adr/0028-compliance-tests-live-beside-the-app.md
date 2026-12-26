# 0028. Compliance tests live beside the app, their evidence inside it

- Status: Accepted
- Date: 2026-12-26

## Context

The owner wants to see, in the app itself, that quantities, duties and approvals are right: which data went in, what was expected, what came out. The
process tests prove that to developers, in a throw-away database that nobody else opens. A test that writes made-up orders must never reach the live
system, and a page that starts tests is a way in when it accepts more than names.

## Decision

Two parts that do not depend on each other:

- **The tests** (`tests/db/compliance`, schema `qa`) are no migration. `npm run compliance` puts them on a throw-away database or on the test site, and
  `npm run db:sql` refuses them for the live one. `qa.guard()` stops every run where the address of the live system is set. One test is one part of a
  transaction that is always taken back: it uses the functions, constraints and rights of the app, and leaves nothing. Nothing is sent, because what
  is taken back was never there for the jobs that send.
- **The evidence** (`ops.compliance_*`) is a migration like any other. Results are only added. A page asks with `public.fn_compliance_ask` for names of
  the list; a worker (`qa.work`, every 30 seconds on the test site) runs them and stores each result at once, so a run that breaks off is taken up again.

Every run first tries five planted cases: one cent beside the right figure, a preparation that fails, a refusal for another reason, a save that should
have been refused, and one right figure. When one of them is not judged as it should be, the release gate stays closed whatever the tests say.

Expected figures are written in the tests by hand. No test asks the app for the figure it compares with.

The person who asks for a run does not review it. Rights to run, reset, review and read are given one by one by the Portal Super Admin.

## Other ways looked at

- **Running the process tests from the page.** They need a database of their own and leave their data in it.
- **A second Supabase project for the tests.** It costs money and has to be kept equal; the test site holds invented data only.
- **Keeping the made-up organizations between runs.** Then the second run starts from what the first one left.

## Consequences

- The live system shows evidence that was brought over (`ops.fn_compliance_bring`), and can run nothing.
- Two people at the same moment cannot be tried inside one transaction. Those cases stay in `tests/db/process/concurrent.sh`.
- A new rule needs a line in `qa.rule` and at least one test; `80_catalog.sql` stops when a test has no rule.
