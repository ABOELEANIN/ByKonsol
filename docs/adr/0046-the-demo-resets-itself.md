# 0046. The demo goes back to its starting point every 48 hours

- Status: Accepted
- Date: 2026-12-27

## Context

RESET DEMO put back what visitors of TRY A DEMO changed. Whoever tested with a password, or as a portal admin acting for a demo organization, left
their requests, tenders and orders behind. The owner wants the demo organizations back at a fixed starting point every 48 hours.

## Decision

- **Everybody's changes are kept.** `core.fn_demo_kept` answers for each change whether it belongs to the demo: everything of a visitor, of people who work in
  a demo organization or as one of its external organizations (also acting; never a Portal Customer), and the rows of a demo organization that a portal admin changes without acting.
- **Scripts write the starting point.** A script or a scheduled job has no sign-in (no `session_id` in the claims), so what it writes stays. Demo data are changed
  by scripts only.
- **A job puts it back.** `demo-reset` runs `core.fn_demo_reset_job` every second day at 03:00 UTC, counted from 29 December 2026, and once more half an hour later
  when the first run failed. RESET DEMO in the settings does the same at once and does not move the next date.
- **A copy first.** `core.demo_copy` keeps the touched rows of the last five resets as they were just before.

## Other ways looked at

- **A snapshot of all demo rows, put in again each time.** Every migration that changes a column would have to change the snapshot too, and what jobs and releases
  add to the demo would be lost.
- **Deleting and loading the demo again.** The data come from many scripts, and links from outside would break.

## Consequences

- A table that people can write needs `zz_audit` or `zz_demo_keep`, or its rows stay after a reset.
- A person who was given an account in a demo organization stays; uploaded files stay in the storage without a row that names them.
- Dates in the demo data do not move with the calendar.
