# How ByKonsol is tested

A rule is tested where it lives. Rights and business rules live in the database, so most of the tests that matter run there.

| What could go wrong                              | Test                       | Runs on                             | When                                      |
| ------------------------------------------------ | -------------------------- | ----------------------------------- | ----------------------------------------- |
| Somebody sees or changes another organization    | `npm run test:tenant`      | Every table and function            | Pull request that touches it, every night |
| Somebody can do more, or less, than their role   | `npm run test:roles`       | Every table, function and duty      | The same                                  |
| An order, shipment or declaration goes wrong     | `npm run test:process`     | 18 operations in eight cases each   | The same                                  |
| The live database differs from this repository   | `npm run db:drift`         | Fingerprint of every kind of object | Every night                               |
| A calculation, a text or an input check is wrong | `npm test`                 | Functions in `src`, no browser      | Every pull request                        |
| A server route lets a visitor in                 | `tests/unit/routeRefusals` | All server routes                   | Every pull request                        |
| A screen does not open, or cannot be used by all | `npm run test:screens`     | Real rights, invented organizations | Every pull request                        |
| A screen looks different                         | `npm run test:pictures`    | 11 main screens, 26 pictures        | Every pull request                        |
| The built app does not start                     | `npm run test:smoke`       | The production build, no database   | Every pull request                        |
| A page becomes heavy                             | `npm run test:weight`      | Every page                          | Every pull request                        |
| Too many people at once                          | `npm run test:load`        | A copy with 40,000 orders           | By hand, before a change to a shared list |
| The tests themselves miss a mistake              | `test:mutation:db`, `:app` | Deliberate mistakes in the rules    | By hand, after a change to a rule         |

What each database test does is in [tests/db/README.md](../../tests/db/README.md), the browser tests in
[tests/screens/README.md](../../tests/screens/README.md).

Numbers that nobody chose: `59_random_years.sql` makes random imports, factory orders, claims and payments and compares what must always be equal, with
a number that repeats a run. The scenarios 1 to 15 are in `58_yearly_ways.sql` and `60_whole_ways.sql`, 16 to 22 in `67` to `69`, 23 to 33 in `73` to `80`, the screen tests and [ACCESS_AND_ADDRESS.md](ACCESS_AND_ADDRESS.md).

What ran on a release is read from the logs by `scripts/release-evidence.mjs` and added to the release as `release-evidence.json`: tests of another
commit count only when all its files are the same.

## Rules

1. **No test touches the live database.** They run on a throw-away PostgreSQL, built from the migrations. The scripts refuse any
   other computer.
2. **Invented data only**, in tests and in pictures. This repository is public.
3. **A corrected defect gets a test that fails without the correction.** Try it on the old version before you commit.
4. **A business operation gets eight cases:** it works, wrong input, no right, two people at once, the same again, a failure
   halfway, working again afterwards, and the history. [matrix.txt](../../tests/db/process/matrix.txt) names the proof of each.
5. **A failing test is never deleted, skipped or loosened to get a green check.** Either the code is wrong or the agreed answer
   changed; the second is said in the pull request.
6. **No test only to raise a number.** It has to fail when a rule is broken.
7. **Put a rule in `lib/` as a plain function**, then a unit test can reach it without a screen.
8. A browser test that changes a person or ends a session makes its own person, because the tests run side by side.

## What a program cannot check

- A screen reader and a person who reads Arabic, once per quarter: [what to try](../../tests/screens/README.md#what-a-program-cannot-check).
- An attack by somebody from outside. This has not been done; it is an open decision of the owner.
- Speed under load in the cloud. The load test runs on one computer ([PERFORMANCE_BASELINE.md](PERFORMANCE_BASELINE.md)).
