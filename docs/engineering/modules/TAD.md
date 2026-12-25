<!-- Made by `npm run scorecard` from functional.json. Do not edit by hand. -->

# TAD: Temporary admission

Goods for production enter under a guarantee, with the duty suspended until they are exported, destroyed or released.

**10.0 of 10** (before: 2.8). Measured 2026-12-25 on releases 1 to 18 live, before that at commit `eeaeb7b`. Self-assessed: this is not a certification.

- Tables: `cst.declaration`, `cst.declaration_line`, `goods_services.lot`, `goods_services.custody_release`, `goods_services.lot_period_extension`, `goods_services.export_consumption`, `cst.guarantee`, `cst.guarantee_move`, `cst.last_day_notice`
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

| Id    | Requirement                                                                     | Status        | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                  | Still open |
| ----- | ------------------------------------------------------------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| TAD-6 | The period of 18 months and one more year has a source                          | VERIFIED PASS | Customs Law 207 of 2020, article 33, in a translation; extra months only with the approval of customs: 43_answers.sql; confirmed by the owner on 24 December 2026 (cst.reg_source.verified_on)                                                                                                                                                                                                                                            |            |
| TAD-7 | The yearly charge for machinery released temporarily (article 34) is worked out | VERIFIED PASS | Tab MACHINERY: charge per started month with the limit per year, payments, and how the machine left; rates kept in cst.machine_rule with their source: 42_machinery.sql, machinery.test.ts, browser test "machinery released temporarily"; the owner answered on 25 December 2026 that a year counts from the temporary release, as the app counts; article 34 is confirmed by the owner on 25 December 2026 (cst.reg_source.verified_on) |            |

## Automation

| Id    | Requirement                                                     | Status        | Evidence                                                                                                                                                                                                                                                                       | Still open |
| ----- | --------------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| TAD-8 | Last days of goods and guarantees are listed with the days left | VERIFIED PASS | cst.fn_last_days and the daily job customs-last-days, 37_last_days.sql: "the message names the paper, the day and what ends", "a day that moved is told again", "the messages of a day are sent once"; DEADLINES with the days left and MESSAGE SENT; browser test "last days" |            |

## Reports

| Id    | Requirement                                                                | Status        | Evidence                                                                                                                                                                                                    | Still open |
| ----- | -------------------------------------------------------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| TAD-9 | Suspended duty, used guarantees and what no guarantee covers, per currency | VERIFIED PASS | public.fn_tad_report, 38_reports.sql: "the report and the overview suspend the same", "before its use it covered nothing"; tab REPORTS with PRINT and DOWNLOAD, browser test "reports: temporary admission" |            |

## Tests

| Id     | Requirement                                                            | Status        | Evidence                    | Still open |
| ------ | ---------------------------------------------------------------------- | ------------- | --------------------------- | ---------- |
| TAD-10 | Rights, wrong input, repeats, cuts and people working at the same time | VERIFIED PASS | tests/db/process/matrix.txt |            |
