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

Both were corrected on 30 December, measured on a local copy (invented data, 350 ms added on the way from the browser to the database,
no graphics card; middle of 9 inbox loads, one run of the map before and two after):

| Page and what is waited for                       | Before | After        | What changed                                                                                       |
| ------------------------------------------------- | ------ | ------------ | -------------------------------------------------------------------------------------------------- |
| Inbox, main content shown (LCP)                   | 0.70 s | 0.10 s       | The page brings the mailboxes; before, it asked for them after it was open                         |
| Inbox, e-mails shown                              | 0.71 s | 0.35 s       | The same                                                                                           |
| My MAP, click on a shipment in the list (INP)     | 1.1 s  | 0.1 to 0.5 s | After a press the globe leaves out one picture, and it rests after a picture that took over 0.25 s |
| My MAP, work for the names while the globe starts | 1.6 s  | 0.2 s        | The width of each name is kept; before, it was measured in every picture                           |

On one slow processor the list of shipments stayed on "Loading…" for over 15 seconds, because the pictures of the globe followed each other
without a gap. It comes now; the test of the days in port shows it.

Whether real people notice it is read on 7 January 2027.

Not measured: the whole service under load, and a factory with more than 3,000 imports a year.
