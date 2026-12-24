<!-- Made by `npm run scorecard` from functional.json. Do not edit by hand. -->

# TAD: Temporary admission

Goods for production enter under a guarantee, with the duty suspended until they are exported, destroyed or released.

**7.3 of 10** (before: 2.8). Measured 2026-12-24 on the branch of releases 1 to 7 (guarantees and claims, zones, proof of origin, landed cost, qualified zones, what goes together, programmes and licences), 1 to 6 live, 7 tested, not live, before that at commit `eeaeb7b`. Self-assessed: this is not a certification.

- Tables: `cst.declaration`, `cst.declaration_line`, `goods_services.lot`, `goods_services.custody_release`, `goods_services.lot_period_extension`, `goods_services.export_consumption`, `cst.guarantee`, `cst.guarantee_move`
- Code: `src/features/claims/`, `src/features/customs/components/custody/`, `supabase/migrations/20261223233000_guarantees_and_claims.sql`

## Database

| Id    | Requirement                                                                                 | Status        | Evidence                                     | Still open |
| ----- | ------------------------------------------------------------------------------------------- | ------------- | -------------------------------------------- | ---------- |
| TAD-1 | Imports, lots in custody, consumption, waste and extensions are kept with their import line | VERIFIED PASS | tests/db/process/18_rules.sql, 29_claims.sql |            |
| TAD-2 | Guarantees and every use, release, extension and reversal of them are kept, without deletes | VERIFIED PASS | 29_claims.sql; test:tenant 0 problems        |            |

## Logic

| Id    | Requirement                                                                               | Status        | Evidence                   | Still open |
| ----- | ----------------------------------------------------------------------------------------- | ------------- | -------------------------- | ---------- |
| TAD-3 | 1,000 imported less 600, 250 and 50 approved waste leaves 100 in custody                  | VERIFIED PASS | 29_claims.sql "V5.0 1"     |            |
| TAD-4 | An import declaration is taken into custody from the screen, in the unit of the goods     | VERIFIED PASS | 29_claims.sql "custody"    |            |
| TAD-5 | A guarantee is released only with the reference of customs, never by production or export | VERIFIED PASS | 29_claims.sql "guarantees" |            |

## Regulatory basis

| Id    | Requirement                                                                     | Status  | Evidence                                              | Still open                                           |
| ----- | ------------------------------------------------------------------------------- | ------- | ----------------------------------------------------- | ---------------------------------------------------- |
| TAD-6 | The period of 18 months and one more year has a source                          | PARTIAL | Customs Law 207 of 2020, article 33, in a translation | A person has to compare it with the Official Gazette |
| TAD-7 | The yearly charge for machinery released temporarily (article 34) is worked out | FAILED  | Only recorded as a source                             | Calculation and confirmation of the rates            |

## Automation

| Id    | Requirement                                                     | Status  | Evidence                                     | Still open                                |
| ----- | --------------------------------------------------------------- | ------- | -------------------------------------------- | ----------------------------------------- |
| TAD-8 | Last days of goods and guarantees are listed with the days left | PARTIAL | 29_claims.sql "deadlines"; shown on the page | No e-mail or inbox message before the day |

## Reports

| Id    | Requirement                                                                | Status  | Evidence                                                   | Still open                                  |
| ----- | -------------------------------------------------------------------------- | ------- | ---------------------------------------------------------- | ------------------------------------------- |
| TAD-9 | Suspended duty, used guarantees and what no guarantee covers, per currency | PARTIAL | 29_claims.sql "money"; the overview of GUARANTEES & CLAIMS | No reconciliation report to print or export |

## Tests

| Id     | Requirement                                                            | Status        | Evidence                    | Still open |
| ------ | ---------------------------------------------------------------------- | ------------- | --------------------------- | ---------- |
| TAD-10 | Rights, wrong input, repeats, cuts and people working at the same time | VERIFIED PASS | tests/db/process/matrix.txt |            |
