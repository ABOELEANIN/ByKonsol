# 0091. Today in a record is the day in the country of the organization

- Status: Accepted
- Date: 2027-01-01

## Context

The pages took today from the zone of the person, the database from world time (`current_date`). Between midnight and 02:00 in Cairo the two differ: a day typed as today was refused as "in the future", and a hand-over of
approvals that starts today began only at 02:00. The checks of a pull request failed in these two hours.

## Decision

- `public.fn_today()` gives the day in the zone of the country of the organization of the signed-in person. Functions that a person calls use it and never `current_date`. A test in `tests/db/process` refuses a new one.
- On the pages `todayIso()` gives the same day. The own time zone of a person (0081) does not count: it changes how a moment is shown, not on which day something is done, and it must not lengthen a right.
- Without a person (nightly jobs) and without a known zone it is the day in world time, on both sides.
- Measurements, nightly jobs, exchange rates, roles given by the system, and the days in a port with what they cost keep `current_date`. The migration and the test name them.

## Consequences

Somebody who chose another zone may see tomorrow's date on the clock while a new record still gets today of the organization. A new function that needs `current_date` is added to the list in the test, with its reason.
