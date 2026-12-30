# Speed of the customs modules

The measurements of the whole app are in [PERFORMANCE_BASELINE.md](PERFORMANCE_BASELINE.md).

- Every foreign key and every `tenant_id` of the `cst` tables has an index; a check refuses a new one without.
- A page asks one function for what it shows. The process test measures the standard lists on a database with many invented rows
  (`13_fast_lists.sql`, `06_speed.sql`).
- The weight of each page is checked in every pull request (`npm run test:weight`).
- Dividing a cost, the yearly rows and the trace work on one organization and the days that were chosen.

- The pages and the yearly report were timed for a factory with 500 imports, 500 factory orders and 500 exports in a year, and for one with 3,000 of each
  ([numbers](PERFORMANCE_BASELINE.md#customs-pages-of-a-large-factory)). With 500 every page opens within 1.2 seconds. With 3,000 most open within 0.7 seconds, cost
  adjustments in 2 and fiscal years in 3. The yearly report is made in the background, so nobody waits for it.
- Reading that larger factory found three slow places, corrected in release 42: imports in custody, where the goods of a lot are, and the rows of a year.

## Real people on the live site, 23 to 29 December 2026

Measured in the browsers of signed-in people (`/admin/speed`). Values are ranges: three of four measurements were within the upper end.

| Measure                    | Goal   | Three of four within | Within the goal | Measurements |
| -------------------------- | ------ | -------------------- | --------------- | ------------ |
| Main content shown (LCP)   | 2.5 s  | 4.0 s                | 45%             | 169          |
| Answer to a click (INP)    | 200 ms | 400 ms               | 64%             | 108          |
| Things that move (CLS)     | 0.10   | 0.10                 | 83%             | 106          |
| First answer of the server | 0.8 s  | 0.8 s                | 79%             | 222          |
| First thing drawn (FCP)    | 1.8 s  | 4.0 s                | 44%             | 203          |

Slowest: the inbox (LCP 6 s) and the map in full screen (INP 1.8 s). One cause was common to every page: the style sheet asked another
server for the fonts before anything was drawn. Since 30 December the fonts are files of the app (`src/app/fonts`).

Not measured: the whole service under load, and a factory with more than 3,000 imports a year.
