<!-- Made by `npm run scorecard` from functional.json, acceptance.json and scenarios.json. Do not edit by hand. -->

# EZN: Economic zone

Goods in a special economic zone; a sale to Egypt is an import.

**9.6 of 10**, target 10. Measured 2026-12-26 on release 42 (migration 20261226241000). Self-assessed: this is not a certification. A verified pass gives all points, a partial implementation half, a verified fail and what needs an external verification none. Every criterion counts, passed or open, at its published weight.

Before (programme V7.1) and now, by the formula until V7.1: 9.5 → **9.5**

What the programmes V7.0 to V7.2 corrected:

- A year closes only when every difference has its settlement or its approved answer (release 28)
- One whole year, from two imports to closed books, is one test in which no amount is typed in (release 32)
- An order is delivered in parts, and the rest stays in work (release 40)
- One factory order with several imports needs approved shares (release 37)
- Goods leave a zone from their own import line (release 41)

- Tables: `goods_services.lot`, `cst.guarantee`, `cst.reg_source`, `cst.ez_period`, `cst.ez_count`, `cst.ez_certificate`, `cst.ez_certificate_line`, `cst.ez_valuation_rule`, `cst.ez_licence`, `cst.ez_licence_goods`, `cst.ez_order`, `cst.ez_move`, `cst.last_day_notice`, `cst.yearly_line`, `cst.settlement`
- Code: `src/features/zones/`, `src/features/claims/`, `src/features/customs/components/custody/`, `supabase/migrations/20261223233000_guarantees_and_claims.sql`, `supabase/migrations/20261224003000_zone_custody.sql`, `supabase/migrations/20261224063000_programmes_and_licences.sql`, `supabase/migrations/20261224083000_zone_production.sql`, `src/features/yearly/`, `src/features/settlements/`

## Database integrity and relationships (15 %)

| Id    | Acceptance criterion                                                 | Status        | Points | Evidence                                                                                                                     | Acceptance tests | Still open |
| ----- | -------------------------------------------------------------------- | ------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| EZN-1 | Receipts, use and balances are kept with their import line           | VERIFIED PASS | 0.5    | Own tables cst.ez_*, the same rules as the free zone                                                                         |                  |            |
| EZN-2 | Certificate of the foreign parts of a product                        | VERIFIED PASS | 0.5    | cst.ez_certificate and ez_certificate_line; the value and the rate of a foreign part come from its import line, 30_zones.sql |                  |            |
| EZN-9 | Licence, approved activity, goods and supervising office of the zone | VERIFIED PASS | 0.5    | Own register cst.ez_licence and ez_licence_goods                                                                             |                  |            |

## Classification and logic (15 %)

| Id     | Acceptance criterion                                                                   | Status        | Points | Evidence                                                                                                                                                                                                                                   | Acceptance tests                       | Still open |
| ------ | -------------------------------------------------------------------------------------- | ------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- | ---------- |
| EZN-10 | Work in progress, finished goods, scrap and local material have a balance of their own | VERIFIED PASS | 0.8    | cst.ez_order and ez_move, 36_production.sql: "store, work, products and waste add up to the book of customs", "local material has a balance of its own"; tab PRODUCTION on /customs/economic-zones; browser test "free and economic zones" |                                        |            |
| EZN-20 | What came into a zone goes out from its own import line, no more than came in          | VERIFIED PASS | 0.8    | 73_sources.sql                                                                                                                                                                                                                             | [scenario 25](../SCENARIO_EVIDENCE.md) |            |

## Calculation accuracy (15 %)

| Id     | Acceptance criterion                                                                    | Status        | Points | Evidence                                                                                      | Acceptance tests                      | Still open |
| ------ | --------------------------------------------------------------------------------------- | ------------- | ------ | --------------------------------------------------------------------------------------------- | ------------------------------------- | ---------- |
| EZN-3  | Values are kept apart and a set rule chooses the basis                                  | VERIFIED PASS | 0.5    | 30_zones.sql "V5.0 6": three rules give three values for customs, an unknown value gives none |                                       |            |
| EZN-11 | A difference of the year from a zone runs from the import line to the charge            | VERIFIED PASS | 0.5    | 54_acceptance.sql                                                                             | [73, 99](../TEST_EVIDENCE.md)         |            |
| EZN-16 | A year of two imports runs from the declaration to closed books with no amount typed in | VERIFIED PASS | 0.5    | 58_yearly_ways.sql                                                                            | [scenario 3](../SCENARIO_EVIDENCE.md) |            |

## Regulatory compliance (15 %)

| Id     | Acceptance criterion                                                                            | Status                | Points | Evidence                                                                                                                                        | Acceptance tests                       | Still open                   |
| ------ | ----------------------------------------------------------------------------------------------- | --------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ---------------------------- |
| EZN-4  | Basis, ceiling and day of the rate have a source                                                | VERIFIED PASS         | 0.4    | Law 83 of 2002, executive regulation, articles 20 and 21, on sczone.eg; confirmed by the owner on 24 December 2026 (cst.reg_source.verified_on) |                                        |                              |
| EZN-5  | The insurance policy for moved goods has a source and can be kept as a guarantee                | VERIFIED PASS         | 0.4    | Article 25; guarantee of the kind INSURANCE; confirmed by the owner on 24 December 2026 (cst.reg_source.verified_on)                            |                                        |                              |
| EZN-12 | Counts and shortages in economic zones have a source                                            | PARTIALLY IMPLEMENTED | 0.2    | A page of the Customs Authority was read                                                                                                        |                                        | A person confirms the source |
| EZN-19 | A settlement on an unconfirmed rule is not sent without an exception approved by another person | VERIFIED PASS         | 0.4    | 69_currency_and_exceptions.sql                                                                                                                  | [scenario 21](../SCENARIO_EVIDENCE.md) |                              |

## Financial integrity (10 %)

| Id     | Acceptance criterion                                                                       | Status        | Points | Evidence                             | Acceptance tests                         | Still open |
| ------ | ------------------------------------------------------------------------------------------ | ------------- | ------ | ------------------------------------ | ---------------------------------------- | ---------- |
| EZN-13 | Values of materials, work and cost stay apart, and duty is never above that on the product | VERIFIED PASS | 0.5    | 30_zones.sql "V5.0 6"                | [9](../TEST_EVIDENCE.md)                 |            |
| EZN-17 | A year closes only when no difference is open                                              | VERIFIED PASS | 0.5    | 55_exposures.sql; 58_yearly_ways.sql | [scenario 3, 4](../SCENARIO_EVIDENCE.md) |            |

## Workflow and automation (10 %)

| Id     | Acceptance criterion                                                                                                         | Status        | Points | Evidence                                                                                                                                                                                                                                                        | Acceptance tests | Still open |
| ------ | ---------------------------------------------------------------------------------------------------------------------------- | ------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| EZN-6  | Warning when goods stay too long                                                                                             | VERIFIED PASS | 0.5    | cst.fn_last_days and the daily job customs-last-days, 37_last_days.sql: "the message names the paper, the day and what ends", "a day that moved is told again", "the messages of a day are sent once"; the last day of every lot in custody, and of the licence |                  |            |
| EZN-18 | An order is delivered in parts: the material of each part moves with it, the rest stays in work and nothing is counted twice | VERIFIED PASS | 0.5    | 72_parts_and_days.sql, concurrent.sh                                                                                                                                                                                                                            |                  |            |

## Frontend and user experience (5 %)

| Id     | Acceptance criterion                                                   | Status                         | Points | Evidence                                                                                                                                                                      | Acceptance tests | Still open                                                           |
| ------ | ---------------------------------------------------------------------- | ------------------------------ | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | -------------------------------------------------------------------- |
| EZN-14 | Works in the browser                                                   | VERIFIED PASS                  | 0.3    | Opened in the browser in the dark and the light theme, by keyboard, against the automatic WCAG rules, and on a phone: tests/screens/screens.spec.ts "free and economic zones" |                  |                                                                      |
| EZN-15 | A person of an organization has worked with the pages of the programme | EXTERNAL VERIFICATION REQUIRED | 0.0    | Tested with invented data only, in the browser tests                                                                                                                          |                  | The owner or a manager goes through the pages and says what is wrong |

## Reporting and reconciliation (5 %)

| Id    | Acceptance criterion       | Status        | Points | Evidence                                                      | Acceptance tests | Still open |
| ----- | -------------------------- | ------------- | ------ | ------------------------------------------------------------- | ---------------- | ---------- |
| EZN-7 | Reconciliation of a period | VERIFIED PASS | 0.5    | PERIODS on /customs/economic-zones, the same as the free zone |                  |            |

## Testing and verification (10 %)

| Id    | Acceptance criterion | Status        | Points | Evidence                                                      | Acceptance tests | Still open |
| ----- | -------------------- | ------------- | ------ | ------------------------------------------------------------- | ---------------- | ---------- |
| EZN-8 | Scenario 6           | VERIFIED PASS | 1.0    | 30_zones.sql "V5.0 6", browser test "free and economic zones" |                  |            |
