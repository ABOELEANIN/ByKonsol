<!-- Made by `npm run scorecard` from functional.json. Do not edit by hand. -->

# FZN: Free zone

Goods in a free zone are outside the customs area; what leaves it is counted against what came in.

**8.7 of 10** (before: 2.5). Measured 2026-12-24 on releases 1 to 16 live; 17 (extra months with their paper, accepted shortages in a free zone, report of the customs committee) tested, not live, before that at commit `eeaeb7b`. Self-assessed: this is not a certification.

- Tables: `goods_services.lot`, `goods_services.custody_balance`, `goods_services.custody_release`, `cst.custody_period`, `cst.custody_count`, `cst.component_certificate`, `cst.component_line`, `cst.valuation_rule`, `cst.zone_licence`, `cst.zone_licence_goods`, `cst.zone_order`, `cst.zone_move`, `cst.last_day_notice`
- Code: `src/features/zones/`, `src/features/claims/`, `src/features/customs/components/custody/`, `supabase/migrations/20261223233000_guarantees_and_claims.sql`, `supabase/migrations/20261224003000_zone_custody.sql`, `supabase/migrations/20261224063000_programmes_and_licences.sql`, `supabase/migrations/20261224083000_zone_production.sql`

## Database

| Id    | Requirement                                                          | Status        | Evidence                                                                                                                                                                      | Still open |
| ----- | -------------------------------------------------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| FZN-1 | Receipts, use and balances are kept with their import line           | VERIFIED PASS | 29_claims.sql "V5.0 5"                                                                                                                                                        |            |
| FZN-2 | Stock counts and approved differences per period                     | VERIFIED PASS | cst.custody_period and cst.custody_count, 30_zones.sql: "close a period", "a difference needs its reason"                                                                     |            |
| FZN-9 | Licence, approved activity, goods and supervising office of the zone | VERIFIED PASS | cst.zone_licence and zone_licence_goods, 35_papers.sql; tab LICENCES names goods that no licence covers, its last day is in DEADLINES; browser test "free and economic zones" |            |

## Logic

| Id     | Requirement                                                                            | Status        | Evidence                                                                                                                                                                                                                              | Still open                                                                                          |
| ------ | -------------------------------------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| FZN-3  | 1,000 and 500 received less 800 used leaves 700                                        | VERIFIED PASS | 29_claims.sql "V5.0 5"                                                                                                                                                                                                                |                                                                                                     |
| FZN-4  | Duty on foreign parts when the product is sold in Egypt                                | PARTIAL       | Investment Law 72 of 2017, article 40, as a valuation rule: foreign parts, without operating cost, never more than on the product; 30_zones.sql works out the same basis for the economic zone                                        | The owner answered "yes" on 24 December 2026; the name of the person who confirms has to be entered |
| FZN-10 | Work in progress, finished goods, scrap and local material have a balance of their own | VERIFIED PASS | cst.zone_order and zone_move, 36_production.sql: "store, work, products and waste add up to the book of customs", "local material has a balance of its own"; tab PRODUCTION on /customs/zones; browser test "free and economic zones" |                                                                                                     |

## Regulatory basis

| Id    | Requirement                                          | Status  | Evidence                                                                                                                                                                                                                                | Still open                                            |
| ----- | ---------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| FZN-5 | The rules of Investment Law 72 of 2017 have a source | PARTIAL | Article 40 in the text of the investment authority; page of customs on shortages and movements in free zones; a shortage is accepted only with a report of the Industrial Control Authority or for goods that evaporate: 43_answers.sql | The name of the person who confirms has to be entered |

## Automation

| Id    | Requirement                      | Status        | Evidence                                                                                                                                                                                                                                                        | Still open |
| ----- | -------------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| FZN-6 | Warning when goods stay too long | VERIFIED PASS | cst.fn_last_days and the daily job customs-last-days, 37_last_days.sql: "the message names the paper, the day and what ends", "a day that moved is told again", "the messages of a day are sent once"; the last day of every lot in custody, and of the licence |            |

## Reports

| Id    | Requirement                | Status        | Evidence                                                                                                                 | Still open |
| ----- | -------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------- |
| FZN-7 | Reconciliation of a period | VERIFIED PASS | PERIODS on /customs/zones with DOWNLOAD: opening, received, used, released, destroyed, book, counted, difference, reason |            |

## Tests

| Id    | Requirement        | Status        | Evidence                                                            | Still open |
| ----- | ------------------ | ------------- | ------------------------------------------------------------------- | ---------- |
| FZN-8 | Balance and rights | VERIFIED PASS | 29_claims.sql, 30_zones.sql, browser test "free and economic zones" |            |
