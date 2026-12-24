<!-- Made by `npm run scorecard` from functional.json. Do not edit by hand. -->

# EZN: Economic zone

Goods in a special economic zone; a sale to Egypt is an import.

**9.0 of 10** (before: 1.4). Measured 2026-12-24 on releases 1 to 16 live; 17 (extra months with their paper, accepted shortages in a free zone, report of the customs committee) tested, not live, before that at commit `eeaeb7b`. Self-assessed: this is not a certification.

- Tables: `goods_services.lot`, `cst.guarantee`, `cst.reg_source`, `cst.custody_period`, `cst.custody_count`, `cst.component_certificate`, `cst.component_line`, `cst.valuation_rule`, `cst.zone_licence`, `cst.zone_licence_goods`, `cst.zone_order`, `cst.zone_move`, `cst.last_day_notice`
- Code: `src/features/zones/`, `src/features/claims/`, `src/features/customs/components/custody/`, `supabase/migrations/20261223233000_guarantees_and_claims.sql`, `supabase/migrations/20261224003000_zone_custody.sql`, `supabase/migrations/20261224063000_programmes_and_licences.sql`, `supabase/migrations/20261224083000_zone_production.sql`

## Database

| Id    | Requirement                                                          | Status        | Evidence                                                                                                                       | Still open |
| ----- | -------------------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| EZN-1 | Receipts, use and balances are kept with their import line           | VERIFIED PASS | Same tables as the free zone                                                                                                   |            |
| EZN-2 | Certificate of the foreign parts of a product                        | VERIFIED PASS | cst.component_certificate and component_line; the value and the rate of a foreign part come from its import line, 30_zones.sql |            |
| EZN-9 | Licence, approved activity, goods and supervising office of the zone | VERIFIED PASS | Same register as the free zone                                                                                                 |            |

## Logic

| Id     | Requirement                                                                            | Status        | Evidence                                                                                                                                                                                                                              | Still open |
| ------ | -------------------------------------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| EZN-3  | Values are kept apart and a set rule chooses the basis                                 | VERIFIED PASS | 30_zones.sql "V5.0 6": three rules give three values for customs, an unknown value gives none                                                                                                                                         |            |
| EZN-10 | Work in progress, finished goods, scrap and local material have a balance of their own | VERIFIED PASS | cst.zone_order and zone_move, 36_production.sql: "store, work, products and waste add up to the book of customs", "local material has a balance of its own"; tab PRODUCTION on /customs/zones; browser test "free and economic zones" |            |

## Regulatory basis

| Id    | Requirement                                                                      | Status  | Evidence                                                               | Still open                                                                                                                                       |
| ----- | -------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| EZN-4 | Basis, ceiling and day of the rate have a source                                 | PARTIAL | Law 83 of 2002, executive regulation, articles 20 and 21, on sczone.eg | The owner answered on 24 December 2026 that manufacturing and operating cost do not count; the name of the person who confirms has to be entered |
| EZN-5 | The insurance policy for moved goods has a source and can be kept as a guarantee | PARTIAL | Article 25; guarantee of the kind INSURANCE                            | The owner answered "yes" on 24 December 2026; the name of the person who confirms has to be entered                                              |

## Automation

| Id    | Requirement                      | Status        | Evidence                                                                                                                                                                                                                                                        | Still open |
| ----- | -------------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| EZN-6 | Warning when goods stay too long | VERIFIED PASS | cst.fn_last_days and the daily job customs-last-days, 37_last_days.sql: "the message names the paper, the day and what ends", "a day that moved is told again", "the messages of a day are sent once"; the last day of every lot in custody, and of the licence |            |

## Reports

| Id    | Requirement                | Status        | Evidence                                             | Still open |
| ----- | -------------------------- | ------------- | ---------------------------------------------------- | ---------- |
| EZN-7 | Reconciliation of a period | VERIFIED PASS | PERIODS on /customs/zones, the same as the free zone |            |

## Tests

| Id    | Requirement | Status        | Evidence                                                      | Still open |
| ----- | ----------- | ------------- | ------------------------------------------------------------- | ---------- |
| EZN-8 | Scenario 6  | VERIFIED PASS | 30_zones.sql "V5.0 6", browser test "free and economic zones" |            |
