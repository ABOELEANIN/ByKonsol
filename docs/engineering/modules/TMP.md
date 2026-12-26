<!-- Made by `npm run scorecard` from functional.json, acceptance.json and scenarios.json. Do not edit by hand. -->

# TMP: Temporary import

Machines and equipment come in for a time. The duty is suspended, a share of it is paid for each month, and the machine leaves or is released for good.

**9.8 of 10**, target 10. Measured 2026-12-26 on release 42 (migration 20261226241000). Self-assessed: this is not a certification. A verified pass gives all points, a partial implementation half, a verified fail and what needs an external verification none. Every criterion counts, passed or open, at its published weight.

Before (programme V7.1) and now, by the formula until V7.1: 9.8 → **9.8**

What the programmes V7.0 to V7.2 corrected:

- Guarantees can be amended, claimed, cancelled and replaced (release 30)
- Giving back a guarantee needs a second person (release 39)
- Rules for machinery, tools and samples (release 42)

- Tables: `cst.machine_stay`, `cst.machine_rule`, `cst.machine_payment`, `cst.machine_extension`, `cst.regime_move`, `cst.guarantee`
- Code: `src/features/obligations/`, `src/features/claims/`, `supabase/migrations/20261224183000_machinery_charge.sql`, `supabase/migrations/20261225123000_obligations_and_regime_moves.sql`, `supabase/migrations/20261225133500_machine_currency_and_release_credit.sql`

## Database integrity and relationships (15 %)

| Id    | Acceptance criterion                                                              | Status        | Points | Evidence                                                         | Acceptance tests | Still open |
| ----- | --------------------------------------------------------------------------------- | ------------- | ------ | ---------------------------------------------------------------- | ---------------- | ---------- |
| TMP-1 | Serial number, permit, last day, extensions and payments of each machine are kept | VERIFIED PASS | 1.5    | 50_obligations.sql "serial number, permit and last day are kept" |                  |            |

## Classification and logic (15 %)

| Id     | Acceptance criterion                                                                         | Status        | Points | Evidence           | Acceptance tests                       | Still open |
| ------ | -------------------------------------------------------------------------------------------- | ------------- | ------ | ------------------ | -------------------------------------- | ---------- |
| TMP-2  | A temporary import is no material: it does not go into stock                                 | VERIFIED PASS | 0.5    | 50_obligations.sql |                                        |            |
| TMP-3  | A machine released for good gets a declaration of its own, and what was paid can be a credit | VERIFIED PASS | 0.5    | 50_obligations.sql |                                        |            |
| TMP-14 | A machine for a contract is let in only under an approved rule for its kind                  | VERIFIED PASS | 0.5    | 75_equipment.sql   | [scenario 29](../SCENARIO_EVIDENCE.md) |            |

## Calculation accuracy (15 %)

| Id    | Acceptance criterion                                                           | Status        | Points | Evidence                            | Acceptance tests          | Still open |
| ----- | ------------------------------------------------------------------------------ | ------------- | ------ | ----------------------------------- | ------------------------- | ---------- |
| TMP-4 | A share for each started month with a limit for the year, also over a leap day | VERIFIED PASS | 1.5    | 42_machinery.sql; 54_acceptance.sql | [10](../TEST_EVIDENCE.md) |            |

## Regulatory compliance (15 %)

| Id    | Acceptance criterion                                   | Status        | Points | Evidence                                                                                                 | Acceptance tests | Still open |
| ----- | ------------------------------------------------------ | ------------- | ------ | -------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| TMP-5 | The yearly charge has a source that a person confirmed | VERIFIED PASS | 1.5    | Customs Law 207 of 2020, article 34, on the page of the Customs Authority; confirmed on 25 December 2026 |                  |            |

## Financial integrity (10 %)

| Id     | Acceptance criterion                                                                               | Status        | Points | Evidence                          | Acceptance tests                      | Still open |
| ------ | -------------------------------------------------------------------------------------------------- | ------------- | ------ | --------------------------------- | ------------------------------------- | ---------- |
| TMP-6  | Paid charges, the credit and the suspended duty stay apart, and a credit taken back does not count | VERIFIED PASS | 0.3    | 50_obligations.sql                |                                       |            |
| TMP-12 | A guarantee keeps every amendment, claim and replacement                                           | VERIFIED PASS | 0.3    | 57_guarantees_finance_support.sql | [scenario 7](../SCENARIO_EVIDENCE.md) |            |
| TMP-13 | Giving back a guarantee needs the word of a second person                                          | VERIFIED PASS | 0.3    | 70_work_roles.sql                 |                                       |            |

## Workflow and automation (10 %)

| Id    | Acceptance criterion                                                                     | Status        | Points | Evidence                                                                     | Acceptance tests | Still open |
| ----- | ---------------------------------------------------------------------------------------- | ------------- | ------ | ---------------------------------------------------------------------------- | ---------------- | ---------- |
| TMP-7 | The last day of the permit, of an extension and of the guarantee is told before it comes | VERIFIED PASS | 1.0    | 50_obligations.sql "the last day is told like every other"; 37_last_days.sql |                  |            |

## Frontend and user experience (5 %)

| Id    | Acceptance criterion                                                        | Status                         | Points | Evidence                                                                                                                                                                             | Acceptance tests | Still open                                                           |
| ----- | --------------------------------------------------------------------------- | ------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- | -------------------------------------------------------------------- |
| TMP-8 | Works in the browser                                                        | VERIFIED PASS                  | 0.3    | Opened in the browser in the dark and the light theme, by keyboard, against the automatic WCAG rules, and on a phone: tests/screens/screens.spec.ts "machinery released temporarily" |                  |                                                                      |
| TMP-9 | A person of an organization has worked with the pages of the programme V6.0 | EXTERNAL VERIFICATION REQUIRED | 0.0    | Tested with invented data only, in the browser tests                                                                                                                                 |                  | The owner or a manager goes through the pages and says what is wrong |

## Reporting and reconciliation (5 %)

| Id     | Acceptance criterion                                          | Status        | Points | Evidence                              | Acceptance tests | Still open |
| ------ | ------------------------------------------------------------- | ------------- | ------ | ------------------------------------- | ---------------- | ---------- |
| TMP-10 | What each machine cost so far, what was paid and what is open | VERIFIED PASS | 0.5    | 42_machinery.sql; src/features/claims |                  |            |

## Testing and verification (10 %)

| Id     | Acceptance criterion                                                                     | Status        | Points | Evidence                                                                 | Acceptance tests | Still open |
| ------ | ---------------------------------------------------------------------------------------- | ------------- | ------ | ------------------------------------------------------------------------ | ---------------- | ---------- |
| TMP-11 | Rights, wrong input, repeats, cuts and two people at once are tested for every operation | VERIFIED PASS | 1.0    | tests/db/process/matrix.txt and coverage.txt; test:tenant and test:roles |                  |            |
