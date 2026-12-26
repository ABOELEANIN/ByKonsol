# Speed: what was measured

Compare the next measurement with these numbers. Real visits are on the screen ENGINEERING HEALTH
(`/admin/engineering-health`); they are too few so far to say anything.

## Many people at once

`npm run test:load`, 25 December 2026, release 32. The database only (PostgreSQL 16), on a computer with 4 processors that also ran the test itself:
8,000 organizations, 23,000 goods, 41,000 places, 40,000 orders, 5,000 shipments, and a factory with 500 imports, 500 factory orders and 500 exports in
one year, all invented. Each person opens a screen every 10 seconds on average, 15 seconds per line. The customs pages are among the screens.

| People | Screens opened | Half within | 95% within | Slowest  |
| ------ | -------------- | ----------- | ---------- | -------- |
| 500    | 725            | 47 ms       | 236 ms     | 1,563 ms |
| 1,000  | 1,392          | 177 ms      | 1,089 ms   | 7,795 ms |

Without the customs pages, before and after the correction of the rules of who may see what (same data, same computer):

| People | 95% within, release 31 | 95% within, release 32 |
| ------ | ---------------------- | ---------------------- |
| 500    | 573 ms                 | 100 ms                 |
| 1,000  | 4,801 ms               | 617 ms                 |
| 2,000  | not measured           | 7,500 ms               |

**Up to 500 people the target of half a second holds; at 1,000 it does not.** No call failed.

Release 40, 26 December 2026, the same test on another computer with 4 processors and PostgreSQL 17, so the two tables are not a before and after:

| People | Screens opened | Half within | 95% within | Slowest  |
| ------ | -------------- | ----------- | ---------- | -------- |
| 100    | 151            | 27 ms       | 141 ms     | 547 ms   |
| 200    | 297            | 23 ms       | 72 ms      | 259 ms   |
| 500    | 780            | 20 ms       | 77 ms      | 596 ms   |
| 1,000  | 1,471          | 29 ms       | 169 ms     | 1,778 ms |

Here half a second holds for all screens together also at 1,000 people. The customs pages alone take up to 1,200 ms then.

## Customs pages of a large factory

One person, the factory above, milliseconds. "Before" is release 31 with the 500 imports only.

| Page or work              | Before      | Release 32 |
| ------------------------- | ----------- | ---------- |
| Cost adjustments          | over 40,000 | 1,107      |
| Fiscal years              | 2,214       | 567        |
| Control tower             | 2,008       | 397        |
| Obligations               | 1,718       | 209        |
| Settlements               | 948         | 324        |
| Zones                     | 298         | 354        |
| Industrial control        | 95          | 213        |
| Claims and guarantees     | 145         | 155        |
| Industrial development    | 59          | 75         |
| Material trace of one lot | 53          | 59         |
| Making the yearly report  | —           | 2,593      |

Release 40 on that other computer: cost adjustments 900, fiscal years 491, settlements 211, control tower 177, obligations 153, zones 115, claims and
guarantees 78, industrial control 72, material trace 23, industrial development 16, making the yearly report 1,228 milliseconds. This run found that the
shared orders of release 37 had made fiscal years slow, 12,674 ms and 25,691 ms for the report: the duty of the import lines was worked out for every order
again. It is worked out once now, and the rows of two years are the same as before, character by character.

**A factory six times as large**, 26 December 2026, release 42 (`LOAD_ORDERS=3000 npm run test:load`): 3,000 imports, 3,000 factory orders and 3,000 exports
in one year, on the same kind of computer, while other tests ran on it. One person, five times each, the middle one in milliseconds. "Before" is the same data
without the corrections of `20261226240000` and `20261226241000`; their answers were compared as a whole and are the same.

| Page or work                                 | Before        | Release 42      |
| -------------------------------------------- | ------------- | --------------- |
| Cost adjustments                             | 5,489         | 1,988           |
| Fiscal years                                 | 3,756         | 3,000           |
| Imports in custody                           | not measured  | 220             |
| Obligations                                  | 692           | 680             |
| Control tower                                | 596           | 586             |
| Zones                                        | 621           | 585             |
| Settlements                                  | 403           | 374             |
| Claims and guarantees                        | 180           | 165             |
| Order lines on their way                     | not there yet | 19              |
| Rows of the whole year, before a report      | 7,863         | 8,242           |
| Making the yearly report at once             | 19,173        | 14,567          |
| The same report in the background, two steps | not there yet | 8,907 and 9,572 |

The list of imports in custody was timed with 450 imports: 300 before, 35 after. Many people at once on that database, after the corrections: with 100 people
95 of 100 screens opened within 106 ms and the slowest took 3.0 seconds; with 500 people 95 of 100 of 1,076 screens within 107 ms and the slowest, a customs
page, 7.8 seconds. Before the corrections that slowest page took 24.7 seconds, with other tests running beside it. **A factory of this size should ask for its year in parts
or in the background.** The live service stops a question after some seconds, so the rows of a whole year may be refused there at once.

What a settlement made due was worked out again for every import line. Now it is worked out once, and one line can be asked for alone. The answers
before and after were compared line by line: no difference.

What this does not say: how the live service behaves. It has a smaller database computer, a network and the app in between. That
needs a load test on a separate copy in the cloud, which costs money and is a decision of the owner.

## Weight of the pages

`npm run test:weight` after a build, 23 December 2026: 77 pages, none over its limit. A page may load 240 KB of script (compressed);
nine heavier ones have their own limit, written with the reason in `scripts/page-weight.mjs`.

| Page                                       | Script | Limit  |
| ------------------------------------------ | ------ | ------ |
| Inbox                                      | 321 KB | 325 KB |
| E-mail setup                               | 319 KB | 325 KB |
| Process drawing board                      | 258 KB | 270 KB |
| My MAP (the globe itself loads afterwards) | 254 KB | 275 KB |
| Organizations                              | 250 KB | 255 KB |
| Orders                                     | 236 KB | 240 KB |

## Known slow points

- In the live service some lists still take over a second on average when they are asked for again: the external organizations
  and the ports. The browser keeps them afterwards, so a person waits once per change.
- The colour rules for readable text needed 2 seconds for 100 rows of a table. Corrected on 23 December 2026: 43 ms.
