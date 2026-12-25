# Engineering baseline

Measured on 23 December 2026 at commit `778ff5b`, before the programme changed anything. Every number comes from a command that was
run, on Node 22 and an empty PostgreSQL 17. This file is not updated: later results go to the [scorecard](ENGINEERING_SCORECARD.md).

## Size

| Measure                       | Value                                                            |
| ----------------------------- | ---------------------------------------------------------------- |
| Files in the repository       | 1,531                                                            |
| Lines in `src/`               | 97,994 (without the generated database types)                    |
| Feature folders               | 25                                                               |
| Pages and API routes          | 71 and 38                                                        |
| Database, built from nothing  | 263 tables and 595 functions within reach of the isolation suite |
| Migrations after the baseline | 28                                                               |

## Code

| Measure                                            | Value                           | Target             |
| -------------------------------------------------- | ------------------------------- | ------------------ |
| TypeScript errors (strict)                         | 0                               | 0                  |
| ESLint errors and warnings                         | 0 and 0                         | 0                  |
| Explicit `any`                                     | 0                               | 0                  |
| Double type assertions (`as unknown as`)           | 68                              | 0 without a reason |
| Functions over 300 lines                           | 75                              | 0                  |
| Functions over 100 lines                           | 262                             | only with a reason |
| Files over 500 lines                               | 51                              | only with a reason |
| Functions with a complexity over 10 / 20 / 30 / 50 | 366 / 142 / 67 / 20             | 0 without a reason |
| Blocks nested deeper than 3                        | 39                              | 0 without a reason |
| Queries built outside the data layer               | 90 in 21 files                  | 0                  |
| Circular imports                                   | 1                               | 0                  |
| Duplicated lines                                   | 3.02% (4,312 lines, 243 places) | below 2%           |
| Unused production packages                         | 0                               | 0                  |
| Unused exports and types                           | 51 and 45                       | 0                  |

The four numbers of the earlier outside review (75 functions, 90 queries, 21 files, 68 assertions) were counted again and are correct.

## Tests

| Suite                                    | Result                                                                          |
| ---------------------------------------- | ------------------------------------------------------------------------------- |
| Unit tests                               | 165 of 165 passed                                                               |
| Line and branch coverage, selected parts | 85.7% and 72.4%                                                                 |
| Line and branch coverage, all of `src/`  | **9.0% and 7.4%** (measured at `6f6d1e2`)                                       |
| Database built from nothing              | passed, 9 seconds                                                               |
| Isolation between organizations          | 263 tables and 595 functions for 11 kinds of people: 0 problems                 |
| Rights per role                          | 7,364 table rights, 368 functions, 357 duties for 7 kinds of people: 0 problems |
| Business processes in the database       | 265 checks, 0 failed                                                            |
| Browser smoke tests                      | 15 of 15                                                                        |
| Page weight                              | 72 pages, 0 over 240 KB                                                         |
| Spreadsheet converter (Python)           | 4 of 4                                                                          |
| Translations                             | 8,300 texts in 11 dictionaries, 0 missing                                       |
| Package audit                            | 0 findings                                                                      |

The coverage shown by `npm test` counts seven selected parts of the code. Over all code it is 9%: most screens and hooks are only
reached by the browser tests, which do not count here. This is the largest gap of the baseline.

## Not measured at the start

Load on a separate environment, speed for real people at the 75th percentile, mutation score, time to restore the service, monthly
availability, and use with a screen reader.
