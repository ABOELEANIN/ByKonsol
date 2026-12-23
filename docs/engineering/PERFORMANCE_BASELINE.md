# Speed: what was measured

Compare the next measurement with these numbers. Real visits are on the screen ENGINEERING HEALTH
(`/admin/engineering-health`); they are too few so far to say anything.

## Many people at once

`npm run test:load`, 23 December 2026. The database only, on a computer with 4 processors that also ran the test itself: 8,000
organizations, 23,000 goods, 41,000 places, 40,000 orders and 5,000 shipments, all invented. Each person opens a screen every 10
seconds on average, 15 seconds per line.

| People | Screens opened | Half within | 95% within | Slowest   |
| ------ | -------------- | ----------- | ---------- | --------- |
| 50     | 74             | 36 ms       | 327 ms     | 434 ms    |
| 100    | 142            | 29 ms       | 107 ms     | 485 ms    |
| 250    | 336            | 26 ms       | 328 ms     | 573 ms    |
| 500    | 728            | 42 ms       | 370 ms     | 894 ms    |
| 1,000  | 1,450          | 377 ms      | 1,713 ms   | 9,465 ms  |
| 2,000  | 1,450          | 3,439 ms    | 7,917 ms   | 12,674 ms |

**Up to 500 people the target of 1 second holds; at 1,000 it does not.** At 2,000 the queue grows: no more screens are answered than at
1,000. No call failed. The slowest screen at 500 people is the list of ports (483 ms, 95% within 776 ms).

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
