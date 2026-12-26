# Speed of the customs modules

The measurements of the whole app are in [PERFORMANCE_BASELINE.md](PERFORMANCE_BASELINE.md).

- Every foreign key and every `tenant_id` of the `cst` tables has an index; a check refuses a new one without.
- A page asks one function for what it shows. The process test measures the standard lists on a database with many invented rows
  (`13_fast_lists.sql`, `06_speed.sql`).
- The weight of each page is checked in every pull request (`npm run test:weight`).
- Dividing a cost, the yearly rows and the trace work on one organization and the days that were chosen.

- The pages and the yearly report were timed for a factory with 500 imports, 500 factory orders and 500 exports in a year: every page opens within
  1.2 seconds, and the report is made in 2.6 seconds at most ([numbers](PERFORMANCE_BASELINE.md#customs-pages-of-a-large-factory)). It runs at once; a progress
  bar is not needed at that size.

Not measured: real people on the live site (too few visits), the whole service under load, and a factory with many thousand imports a year.
