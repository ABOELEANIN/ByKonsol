# Speed of the customs modules

The measurements of the whole app are in [PERFORMANCE_BASELINE.md](PERFORMANCE_BASELINE.md).

- Every foreign key and every `tenant_id` of the `cst` tables has an index; a check refuses a new one without.
- A page asks one function for what it shows. The process test measures the standard lists on a database with many invented rows
  (`13_fast_lists.sql`, `06_speed.sql`).
- The weight of each page is checked in every pull request (`npm run test:weight`).
- Dividing a cost, the yearly rows and the trace work on one organization and the days that were chosen.

Not measured: real people on the live site (too few visits), and the yearly reconciliation of a factory with a year of real orders. The limits are
known for the database alone: 500 people at once within the target, 1,000 not.
