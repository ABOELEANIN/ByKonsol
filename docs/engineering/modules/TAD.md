<!-- Made by `npm run scorecard` from functional.json, acceptance.json and scenarios.json. Do not edit by hand. -->

# TAD: Temporary admission

Goods for production enter under a guarantee, with the duty suspended until they are exported, destroyed or released.

**9.5 of 10**, target 10. Measured 2026-12-26 on release 42 (migration 20261226241000). Self-assessed: this is not a certification. A verified pass gives all points, a partial implementation half, a verified fail and what needs an external verification none. Every criterion counts, passed or open, at its published weight.

Before (programme V7.1) and now, by the formula until V7.1: 9.4 → **9.4**

What the programmes V7.0 to V7.2 corrected:

- A difference belongs to its import line and is never set off against another (release 28)
- The amount of a settlement comes from the difference, not from the person who types (release 28)
- Guarantees can be amended, claimed, cancelled and replaced (release 30)
- The monthly charge counts from the registration of the import, and an unconfirmed rule needs an approved exception (release 38)
- One factory order with several imports needs approved shares (release 37)
- Holds count what is left, not the whole shipment (release 41)

- Tables: `cst.declaration`, `cst.declaration_line`, `goods_services.lot`, `goods_services.custody_release`, `goods_services.lot_period_extension`, `goods_services.export_consumption`, `cst.guarantee`, `cst.guarantee_move`, `cst.last_day_notice`, `cst.obligation_move`, `cst.regime_move`, `cst.yearly_report`, `cst.yearly_line`, `cst.settlement`, `cst.settlement_amount`, `cst.charge_rule`
- Code: `src/features/claims/`, `src/features/customs/components/custody/`, `supabase/migrations/20261223233000_guarantees_and_claims.sql`, `src/features/obligations/`, `src/features/yearly/`, `src/features/settlements/`, `supabase/migrations/20261225123000_obligations_and_regime_moves.sql`, `supabase/migrations/20261225133000_fiscal_years_and_settlements.sql`

## Database integrity and relationships (15 %)

| Id     | Acceptance criterion                                                                        | Status        | Points | Evidence                                     | Acceptance tests                       | Still open |
| ------ | ------------------------------------------------------------------------------------------- | ------------- | ------ | -------------------------------------------- | -------------------------------------- | ---------- |
| TAD-1  | Imports, lots in custody, consumption, waste and extensions are kept with their import line | VERIFIED PASS | 0.5    | tests/db/process/18_rules.sql, 29_claims.sql |                                        |            |
| TAD-2  | Guarantees and every use, release, extension and reversal of them are kept, without deletes | VERIFIED PASS | 0.5    | 29_claims.sql; test:tenant 0 problems        |                                        |            |
| TAD-20 | An export of finished goods names its shipment and the version of its sales order           | VERIFIED PASS | 0.5    | 73_sources.sql, 80_scenarios.sql             | [scenario 23](../SCENARIO_EVIDENCE.md) |            |

## Classification and logic (15 %)

| Id     | Acceptance criterion                                                                               | Status        | Points | Evidence                                      | Acceptance tests          | Still open |
| ------ | -------------------------------------------------------------------------------------------------- | ------------- | ------ | --------------------------------------------- | ------------------------- | ---------- |
| TAD-4  | An import declaration is taken into custody from the screen, in the unit of the goods              | VERIFIED PASS | 0.4    | 29_claims.sql "custody"                       |                           |            |
| TAD-5  | A guarantee is released only with the reference of customs, never by production or export          | VERIFIED PASS | 0.4    | 29_claims.sql "guarantees"                    |                           |            |
| TAD-11 | A regime change keeps the first declaration, and a part released for the local market gets its own | VERIFIED PASS | 0.4    | 50_obligations.sql; 54_acceptance.sql         | [12](../TEST_EVIDENCE.md) |            |
| TAD-21 | Eleven reconciliations stand beside each other with open quantity, open amount and last day        | VERIFIED PASS | 0.4    | 89_zzzzz_zzzzzzzzzzzzzzzzz_reconciliation.sql |                           |            |

## Calculation accuracy (15 %)

| Id     | Acceptance criterion                                                                                      | Status        | Points | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                  | Acceptance tests                              | Still open |
| ------ | --------------------------------------------------------------------------------------------------------- | ------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ---------- |
| TAD-3  | 1,000 imported less 600, 250 and 50 approved waste leaves 100 in custody                                  | VERIFIED PASS | 0.4    | 29_claims.sql "V5.0 1"                                                                                                                                                                                                                                                                                                                                                                                                                    |                                               |            |
| TAD-7  | The yearly charge for machinery released temporarily (article 34) is worked out                           | VERIFIED PASS | 0.4    | Tab MACHINERY: charge per started month with the limit per year, payments, and how the machine left; rates kept in cst.machine_rule with their source: 42_machinery.sql, machinery.test.ts, browser test "machinery released temporarily"; the owner answered on 25 December 2026 that a year counts from the temporary release, as the app counts; article 34 is confirmed by the owner on 25 December 2026 (cst.reg_source.verified_on) |                                               |            |
| TAD-12 | What was used over the accepted figures becomes duty of the import line, and the charge counts its months | VERIFIED PASS | 0.4    | 51_yearly_settlements.sql; 54_acceptance.sql                                                                                                                                                                                                                                                                                                                                                                                              | [55, 62, 69, 70, 71, 74](../TEST_EVIDENCE.md) |            |
| TAD-18 | From the import over the excess to the release of the guarantee every amount agrees                       | VERIFIED PASS | 0.4    | 60_whole_ways.sql                                                                                                                                                                                                                                                                                                                                                                                                                         | [scenario 2](../SCENARIO_EVIDENCE.md)         |            |

## Regulatory compliance (15 %)

| Id     | Acceptance criterion                                                                            | Status                | Points | Evidence                                                                                                                                                                                       | Acceptance tests                       | Still open                                                       |
| ------ | ----------------------------------------------------------------------------------------------- | --------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ---------------------------------------------------------------- |
| TAD-6  | The period of 18 months and one more year has a source                                          | VERIFIED PASS         | 0.5    | Customs Law 207 of 2020, article 33, in a translation; extra months only with the approval of customs: 43_answers.sql; confirmed by the owner on 24 December 2026 (cst.reg_source.verified_on) |                                        |                                                                  |
| TAD-13 | The charge of 1.5 % a month has a source                                                        | PARTIALLY IMPLEMENTED | 0.3    | Customs Law 207 of 2020, articles 1, 15 and 33: the full Arabic text and a full translation agree                                                                                              |                                        | Compare with the Official Gazette, also from which day it counts |
| TAD-19 | A settlement on an unconfirmed rule is not sent without an exception approved by another person | VERIFIED PASS         | 0.5    | 69_currency_and_exceptions.sql                                                                                                                                                                 | [scenario 21](../SCENARIO_EVIDENCE.md) |                                                                  |

## Financial integrity (10 %)

| Id     | Acceptance criterion                                                                 | Status        | Points | Evidence          | Acceptance tests               | Still open |
| ------ | ------------------------------------------------------------------------------------ | ------------- | ------ | ----------------- | ------------------------------ | ---------- |
| TAD-14 | Suspended duty is an obligation: nothing of it comes back, and a guarantee covers it | VERIFIED PASS | 1.0    | 54_acceptance.sql | [5, 6, 7](../TEST_EVIDENCE.md) |            |

## Workflow and automation (10 %)

| Id    | Acceptance criterion                                            | Status        | Points | Evidence                                                                                                                                                                                                                                                                       | Acceptance tests | Still open |
| ----- | --------------------------------------------------------------- | ------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- | ---------- |
| TAD-8 | Last days of goods and guarantees are listed with the days left | VERIFIED PASS | 1.0    | cst.fn_last_days and the daily job customs-last-days, 37_last_days.sql: "the message names the paper, the day and what ends", "a day that moved is told again", "the messages of a day are sent once"; DEADLINES with the days left and MESSAGE SENT; browser test "last days" |                  |            |

## Frontend and user experience (5 %)

| Id     | Acceptance criterion                                                        | Status                         | Points | Evidence                                                                                                                                                                                           | Acceptance tests | Still open                                                           |
| ------ | --------------------------------------------------------------------------- | ------------------------------ | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | -------------------------------------------------------------------- |
| TAD-15 | Works in the browser                                                        | VERIFIED PASS                  | 0.3    | Opened in the browser in the dark and the light theme, by keyboard, against the automatic WCAG rules, and on a phone: tests/screens/screens.spec.ts "guarantees and claims", "customs obligations" |                  |                                                                      |
| TAD-16 | A person of an organization has worked with the pages of the programme V6.0 | EXTERNAL VERIFICATION REQUIRED | 0.0    | Tested with invented data only, in the browser tests                                                                                                                                               |                  | The owner or a manager goes through the pages and says what is wrong |

## Reporting and reconciliation (5 %)

| Id     | Acceptance criterion                                                             | Status        | Points | Evidence                                                                                                                                                                                                    | Acceptance tests | Still open |
| ------ | -------------------------------------------------------------------------------- | ------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| TAD-9  | Suspended duty, used guarantees and what no guarantee covers, per currency       | VERIFIED PASS | 0.3    | public.fn_tad_report, 38_reports.sql: "the report and the overview suspend the same", "before its use it covered nothing"; tab REPORTS with PRINT and DOWNLOAD, browser test "reports: temporary admission" |                  |            |
| TAD-17 | The yearly report shows each import line with what was used, accepted and is due | VERIFIED PASS | 0.3    | 51_yearly_settlements.sql                                                                                                                                                                                   |                  |            |

## Testing and verification (10 %)

| Id     | Acceptance criterion                                                   | Status        | Points | Evidence                    | Acceptance tests | Still open |
| ------ | ---------------------------------------------------------------------- | ------------- | ------ | --------------------------- | ---------------- | ---------- |
| TAD-10 | Rights, wrong input, repeats, cuts and people working at the same time | VERIFIED PASS | 1.0    | tests/db/process/matrix.txt |                  |            |
