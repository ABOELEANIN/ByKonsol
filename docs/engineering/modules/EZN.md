<!-- Made by `npm run scorecard` from functional.json and acceptance.json. Do not edit by hand. -->

# EZN: Economic zone

Goods in a special economic zone; a sale to Egypt is an import.

**9.8 of 10.** Measured 2026-12-25 on release 30 (migration 20261225213000). Self-assessed: this is not a certification. Pass gives all points, partial gives half, failed and unverified give none.

- Tables: `goods_services.lot`, `cst.guarantee`, `cst.reg_source`, `cst.custody_period`, `cst.custody_count`, `cst.component_certificate`, `cst.component_line`, `cst.valuation_rule`, `cst.zone_licence`, `cst.zone_licence_goods`, `cst.zone_order`, `cst.zone_move`, `cst.last_day_notice`, `cst.yearly_line`, `cst.settlement`
- Code: `src/features/zones/`, `src/features/claims/`, `src/features/customs/components/custody/`, `supabase/migrations/20261223233000_guarantees_and_claims.sql`, `supabase/migrations/20261224003000_zone_custody.sql`, `supabase/migrations/20261224063000_programmes_and_licences.sql`, `supabase/migrations/20261224083000_zone_production.sql`, `src/features/yearly/`, `src/features/settlements/`

## Database integrity and relationships (15 %)

| Id    | Acceptance criterion                                                 | Status        | Points | Evidence                                                                                                                       | Acceptance tests | Still open |
| ----- | -------------------------------------------------------------------- | ------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------ | ---------------- | ---------- |
| EZN-1 | Receipts, use and balances are kept with their import line           | VERIFIED PASS | 0.5    | Same tables as the free zone                                                                                                   |                  |            |
| EZN-2 | Certificate of the foreign parts of a product                        | VERIFIED PASS | 0.5    | cst.component_certificate and component_line; the value and the rate of a foreign part come from its import line, 30_zones.sql |                  |            |
| EZN-9 | Licence, approved activity, goods and supervising office of the zone | VERIFIED PASS | 0.5    | Same register as the free zone                                                                                                 |                  |            |

## Classification and logic (15 %)

| Id     | Acceptance criterion                                                                   | Status        | Points | Evidence                                                                                                                                                                                                                              | Acceptance tests | Still open |
| ------ | -------------------------------------------------------------------------------------- | ------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| EZN-10 | Work in progress, finished goods, scrap and local material have a balance of their own | VERIFIED PASS | 1.5    | cst.zone_order and zone_move, 36_production.sql: "store, work, products and waste add up to the book of customs", "local material has a balance of its own"; tab PRODUCTION on /customs/zones; browser test "free and economic zones" |                  |            |

## Calculation accuracy (15 %)

| Id     | Acceptance criterion                                                         | Status        | Points | Evidence                                                                                      | Acceptance tests              | Still open |
| ------ | ---------------------------------------------------------------------------- | ------------- | ------ | --------------------------------------------------------------------------------------------- | ----------------------------- | ---------- |
| EZN-3  | Values are kept apart and a set rule chooses the basis                       | VERIFIED PASS | 0.8    | 30_zones.sql "V5.0 6": three rules give three values for customs, an unknown value gives none |                               |            |
| EZN-11 | A difference of the year from a zone runs from the import line to the charge | VERIFIED PASS | 0.8    | 54_acceptance.sql                                                                             | [73, 99](../TEST_EVIDENCE.md) |            |

## Regulatory compliance (15 %)

| Id     | Acceptance criterion                                                             | Status        | Points | Evidence                                                                                                                                        | Acceptance tests | Still open                   |
| ------ | -------------------------------------------------------------------------------- | ------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------------------------- |
| EZN-4  | Basis, ceiling and day of the rate have a source                                 | VERIFIED PASS | 0.5    | Law 83 of 2002, executive regulation, articles 20 and 21, on sczone.eg; confirmed by the owner on 24 December 2026 (cst.reg_source.verified_on) |                  |                              |
| EZN-5  | The insurance policy for moved goods has a source and can be kept as a guarantee | VERIFIED PASS | 0.5    | Article 25; guarantee of the kind INSURANCE; confirmed by the owner on 24 December 2026 (cst.reg_source.verified_on)                            |                  |                              |
| EZN-12 | Counts and shortages in economic zones have a source                             | PARTIAL       | 0.3    | A page of the Customs Authority was read                                                                                                        |                  | A person confirms the source |

## Financial integrity (10 %)

| Id     | Acceptance criterion                                                                       | Status        | Points | Evidence              | Acceptance tests         | Still open |
| ------ | ------------------------------------------------------------------------------------------ | ------------- | ------ | --------------------- | ------------------------ | ---------- |
| EZN-13 | Values of materials, work and cost stay apart, and duty is never above that on the product | VERIFIED PASS | 1.0    | 30_zones.sql "V5.0 6" | [9](../TEST_EVIDENCE.md) |            |

## Workflow and automation (10 %)

| Id    | Acceptance criterion             | Status        | Points | Evidence                                                                                                                                                                                                                                                        | Acceptance tests | Still open |
| ----- | -------------------------------- | ------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| EZN-6 | Warning when goods stay too long | VERIFIED PASS | 1.0    | cst.fn_last_days and the daily job customs-last-days, 37_last_days.sql: "the message names the paper, the day and what ends", "a day that moved is told again", "the messages of a day are sent once"; the last day of every lot in custody, and of the licence |                  |            |

## Frontend and user experience (5 %)

| Id     | Acceptance criterion | Status        | Points | Evidence                                                                                                                                                                      | Acceptance tests | Still open |
| ------ | -------------------- | ------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| EZN-14 | Works in the browser | VERIFIED PASS | 0.5    | Opened in the browser in the dark and the light theme, by keyboard, against the automatic WCAG rules, and on a phone: tests/screens/screens.spec.ts "free and economic zones" |                  |            |

## Reporting and reconciliation (5 %)

| Id    | Acceptance criterion       | Status        | Points | Evidence                                             | Acceptance tests | Still open |
| ----- | -------------------------- | ------------- | ------ | ---------------------------------------------------- | ---------------- | ---------- |
| EZN-7 | Reconciliation of a period | VERIFIED PASS | 0.5    | PERIODS on /customs/zones, the same as the free zone |                  |            |

## Testing and verification (10 %)

| Id    | Acceptance criterion | Status        | Points | Evidence                                                      | Acceptance tests | Still open |
| ----- | -------------------- | ------------- | ------ | ------------------------------------------------------------- | ---------------- | ---------- |
| EZN-8 | Scenario 6           | VERIFIED PASS | 1.0    | 30_zones.sql "V5.0 6", browser test "free and economic zones" |                  |            |
