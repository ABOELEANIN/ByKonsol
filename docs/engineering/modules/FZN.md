<!-- Made by `npm run scorecard` from functional.json, acceptance.json and scenarios.json. Do not edit by hand. -->

# FZN: Free zone

Goods in a free zone are outside the customs area; what leaves it is counted against what came in.

**9.8 of 10**, target 10. Measured 2026-12-26 on release 42 (migration 20261226241000). Self-assessed: this is not a certification. A verified pass gives all points, a partial implementation half, a verified fail and what needs an external verification none. Every criterion counts, passed or open, at its published weight.

Before (programme V7.1) and now, by the formula until V7.1: 9.8 → **9.8**

What the programmes V7.0 to V7.2 corrected:

- A place of filing, loading or discharge counts only with a confirmed use (release 28)
- Lists with search, order, own views and download (release 31)
- An order is delivered in parts, and the rest stays in work (release 40)
- Machinery by the piece (release 42)

- Tables: `goods_services.lot`, `goods_services.custody_balance`, `goods_services.custody_release`, `cst.custody_period`, `cst.custody_count`, `cst.component_certificate`, `cst.component_line`, `cst.valuation_rule`, `cst.zone_licence`, `cst.zone_licence_goods`, `cst.zone_order`, `cst.zone_move`, `cst.last_day_notice`
- Code: `src/features/zones/`, `src/features/claims/`, `src/features/customs/components/custody/`, `supabase/migrations/20261223233000_guarantees_and_claims.sql`, `supabase/migrations/20261224003000_zone_custody.sql`, `supabase/migrations/20261224063000_programmes_and_licences.sql`, `supabase/migrations/20261224083000_zone_production.sql`

## Database integrity and relationships (15 %)

| Id    | Acceptance criterion                                                 | Status        | Points | Evidence                                                                                                                                                                      | Acceptance tests | Still open |
| ----- | -------------------------------------------------------------------- | ------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| FZN-1 | Receipts, use and balances are kept with their import line           | VERIFIED PASS | 0.5    | 29_claims.sql "V5.0 5"                                                                                                                                                        |                  |            |
| FZN-2 | Stock counts and approved differences per period                     | VERIFIED PASS | 0.5    | cst.custody_period and cst.custody_count, 30_zones.sql: "close a period", "a difference needs its reason"                                                                     |                  |            |
| FZN-9 | Licence, approved activity, goods and supervising office of the zone | VERIFIED PASS | 0.5    | cst.zone_licence and zone_licence_goods, 35_papers.sql; tab LICENCES names goods that no licence covers, its last day is in DEADLINES; browser test "free and economic zones" |                  |            |

## Classification and logic (15 %)

| Id     | Acceptance criterion                                                                               | Status        | Points | Evidence                                                                                                                                                                                                                              | Acceptance tests                       | Still open |
| ------ | -------------------------------------------------------------------------------------------------- | ------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ---------- |
| FZN-10 | Work in progress, finished goods, scrap and local material have a balance of their own             | VERIFIED PASS | 0.8    | cst.zone_order and zone_move, 36_production.sql: "store, work, products and waste add up to the book of customs", "local material has a balance of its own"; tab PRODUCTION on /customs/zones; browser test "free and economic zones" |                                        |            |
| FZN-17 | Machinery in a zone is counted by the piece, apart from stock, and leaves with its own declaration | VERIFIED PASS | 0.8    | 75_equipment.sql                                                                                                                                                                                                                      | [scenario 29](../SCENARIO_EVIDENCE.md) |            |

## Calculation accuracy (15 %)

| Id    | Acceptance criterion                                    | Status        | Points | Evidence                                                                                                                                                                                                                                                                | Acceptance tests | Still open |
| ----- | ------------------------------------------------------- | ------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| FZN-3 | 1,000 and 500 received less 800 used leaves 700         | VERIFIED PASS | 0.8    | 29_claims.sql "V5.0 5"                                                                                                                                                                                                                                                  |                  |            |
| FZN-4 | Duty on foreign parts when the product is sold in Egypt | VERIFIED PASS | 0.8    | Investment Law 72 of 2017, article 40, as a valuation rule: foreign parts, without operating cost, never more than on the product; 30_zones.sql works out the same basis for the economic zone; confirmed by the owner on 24 December 2026 (cst.reg_source.verified_on) |                  |            |

## Regulatory compliance (15 %)

| Id    | Acceptance criterion                                 | Status        | Points | Evidence                                                                                                                                                                                                                                                                                                         | Acceptance tests | Still open |
| ----- | ---------------------------------------------------- | ------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| FZN-5 | The rules of Investment Law 72 of 2017 have a source | VERIFIED PASS | 1.5    | Article 40 in the text of the investment authority; page of customs on shortages and movements in free zones; a shortage is accepted only with a report of the Industrial Control Authority or for goods that evaporate: 43_answers.sql; confirmed by the owner on 24 December 2026 (cst.reg_source.verified_on) |                  |            |

## Financial integrity (10 %)

| Id     | Acceptance criterion                                        | Status        | Points | Evidence                  | Acceptance tests | Still open |
| ------ | ----------------------------------------------------------- | ------------- | ------ | ------------------------- | ---------------- | ---------- |
| FZN-11 | Duty of a sale from the zone and its other taxes stay apart | VERIFIED PASS | 1.0    | 30_zones.sql "zone taxes" |                  |            |

## Workflow and automation (10 %)

| Id     | Acceptance criterion                                                                                                         | Status        | Points | Evidence                                                                                                                                                                                                                                                        | Acceptance tests                      | Still open |
| ------ | ---------------------------------------------------------------------------------------------------------------------------- | ------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ---------- |
| FZN-6  | Warning when goods stay too long                                                                                             | VERIFIED PASS | 0.3    | cst.fn_last_days and the daily job customs-last-days, 37_last_days.sql: "the message names the paper, the day and what ends", "a day that moved is told again", "the messages of a day are sent once"; the last day of every lot in custody, and of the licence |                                       |            |
| FZN-13 | An export of a zone asks its questions before it leaves                                                                      | VERIFIED PASS | 0.3    | 53_trace_and_tower.sql                                                                                                                                                                                                                                          |                                       |            |
| FZN-15 | A lot that was not counted, or a shortage without its paper, holds the closing of a period                                   | VERIFIED PASS | 0.3    | 30_zones.sql                                                                                                                                                                                                                                                    | [scenario 6](../SCENARIO_EVIDENCE.md) |            |
| FZN-16 | An order is delivered in parts: the material of each part moves with it, the rest stays in work and nothing is counted twice | VERIFIED PASS | 0.3    | 72_parts_and_days.sql, concurrent.sh                                                                                                                                                                                                                            |                                       |            |

## Frontend and user experience (5 %)

| Id     | Acceptance criterion                                                   | Status                         | Points | Evidence                                                                                                                                                                      | Acceptance tests | Still open                                                           |
| ------ | ---------------------------------------------------------------------- | ------------------------------ | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | -------------------------------------------------------------------- |
| FZN-12 | Works in the browser                                                   | VERIFIED PASS                  | 0.3    | Opened in the browser in the dark and the light theme, by keyboard, against the automatic WCAG rules, and on a phone: tests/screens/screens.spec.ts "free and economic zones" |                  |                                                                      |
| FZN-14 | A person of an organization has worked with the pages of the programme | EXTERNAL VERIFICATION REQUIRED | 0.0    | Tested with invented data only, in the browser tests                                                                                                                          |                  | The owner or a manager goes through the pages and says what is wrong |

## Reporting and reconciliation (5 %)

| Id    | Acceptance criterion       | Status        | Points | Evidence                                                                                                                 | Acceptance tests | Still open |
| ----- | -------------------------- | ------------- | ------ | ------------------------------------------------------------------------------------------------------------------------ | ---------------- | ---------- |
| FZN-7 | Reconciliation of a period | VERIFIED PASS | 0.5    | PERIODS on /customs/zones with DOWNLOAD: opening, received, used, released, destroyed, book, counted, difference, reason |                  |            |

## Testing and verification (10 %)

| Id    | Acceptance criterion | Status        | Points | Evidence                                                            | Acceptance tests | Still open |
| ----- | -------------------- | ------------- | ------ | ------------------------------------------------------------------- | ---------------- | ---------- |
| FZN-8 | Balance and rights   | VERIFIED PASS | 1.0    | 29_claims.sql, 30_zones.sql, browser test "free and economic zones" |                  |            |
