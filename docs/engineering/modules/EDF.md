<!-- Made by `npm run scorecard` from functional.json, acceptance.json and scenarios.json. Do not edit by hand. -->

# EDF: Export support

A share of the export value that a support programme pays back.

**9.0 of 10**, target 10. Measured 2026-12-26 on release 42 (migration 20261226241000). Self-assessed: this is not a certification. A verified pass gives all points, a partial implementation half, a verified fail and what needs an external verification none. Every criterion counts, passed or open, at its published weight.

Before (programme V7.1) and now, by the formula until V7.1: 8.2 → **8.3**

What the programmes V7.0 to V7.2 corrected:

- The expected money comes from the programme and the receipts of exports (release 30)
- Support is proven to move no duty and no guarantee (release 32)
- The missing decision of the Fund is a line of its own in the list of missing papers (release 39)
- Ceiling, part payment and correction proven with worked figures (release 42)

- Tables: `cst.claim`, `cst.claim_line`, `cst.claim_event`, `cst.declaration_line`, `cst.regime_pair`, `cst.support_programme`, `cst.support_rate`
- Code: `src/features/claims/`, `src/features/customs/components/custody/`, `supabase/migrations/20261223233000_guarantees_and_claims.sql`, `supabase/migrations/20261224063000_programmes_and_licences.sql`, `supabase/migrations/20261225163000_support_additions.sql`

## Database integrity and relationships (15 %)

| Id    | Acceptance criterion                                             | Status        | Points | Evidence                                                                                                                                                                     | Acceptance tests | Still open |
| ----- | ---------------------------------------------------------------- | ------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| EDF-1 | Claims per programme with value, rate and amount per export line | VERIFIED PASS | 0.8    | 29_claims.sql; test:tenant 0 problems                                                                                                                                        |                  |            |
| EDF-2 | Programmes with rates, ceilings and last days                    | VERIFIED PASS | 0.8    | cst.support_programme and support_rate, 35_papers.sql; a claim takes only the rate of its HS code, exports of its days, and never more than the limit. The list starts empty |                  |            |

## Classification and logic (15 %)

| Id    | Acceptance criterion                                 | Status        | Points | Evidence                                                                                                                      | Acceptance tests | Still open |
| ----- | ---------------------------------------------------- | ------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| EDF-4 | The same export value is claimed once in a programme | VERIFIED PASS | 0.8    | 29_claims.sql "claims"                                                                                                        |                  |            |
| EDF-5 | Exports of free zones are left out                   | VERIFIED PASS | 0.8    | 35_papers.sql: a programme that leaves out zones refuses the export, whichever comes first; browser test "support programmes" |                  |            |

## Calculation accuracy (15 %)

| Id     | Acceptance criterion                                                                                 | Status        | Points | Evidence                                             | Acceptance tests                       | Still open |
| ------ | ---------------------------------------------------------------------------------------------------- | ------------- | ------ | ---------------------------------------------------- | -------------------------------------- | ---------- |
| EDF-3  | 500,000 claimed, 450,000 approved, 300,000 received leaves 150,000 to receive and 50,000 undecided   | VERIFIED PASS | 0.5    | 29_claims.sql "V5.0 4"; tests/unit/claims.test.ts    |                                        |            |
| EDF-10 | Value times rate with what the programme adds and takes off: 530,000                                 | VERIFIED PASS | 0.5    | 54_acceptance.sql; src/features/claims/lib/claims.ts | [37](../TEST_EVIDENCE.md)              |            |
| EDF-16 | The ceiling, a part that was received and a receipt taken back give the amount that is still to come | VERIFIED PASS | 0.5    | 80_scenarios.sql                                     | [scenario 30](../SCENARIO_EVIDENCE.md) |            |

## Regulatory compliance (15 %)

| Id     | Acceptance criterion                                                                                   | Status        | Points | Evidence                                                                                                           | Acceptance tests | Still open                                                               |
| ------ | ------------------------------------------------------------------------------------------------------ | ------------- | ------ | ------------------------------------------------------------------------------------------------------------------ | ---------------- | ------------------------------------------------------------------------ |
| EDF-6  | Rates, ceilings and conditions have a source                                                           | VERIFIED FAIL | 0.0    | Newspapers name figures and disagree about free zones; a law firm names 40 % added value for the earlier programme |                  | Decision of the Export Development Fund with rates, limits and last days |
| EDF-15 | The status of its legal sources and the missing papers are followed in the app, apart from the program | VERIFIED PASS | 0.8    | 71_rule_evidence.sql                                                                                               |                  |                                                                          |

## Financial integrity (10 %)

| Id     | Acceptance criterion                                                                 | Status        | Points | Evidence                                        | Acceptance tests                       | Still open |
| ------ | ------------------------------------------------------------------------------------ | ------------- | ------ | ----------------------------------------------- | -------------------------------------- | ---------- |
| EDF-11 | Claimed, approved, refused, recognised by Finance, received and open are six amounts | VERIFIED PASS | 0.5    | 53_trace_and_tower.sql "support"; 29_claims.sql | [38](../TEST_EVIDENCE.md)              |            |
| EDF-14 | Support moves no duty and no guarantee                                               | VERIFIED PASS | 0.5    | 60_whole_ways.sql                               | [scenario 10](../SCENARIO_EVIDENCE.md) |            |

## Workflow and automation (10 %)

| Id    | Acceptance criterion                                                  | Status        | Points | Evidence                                            | Acceptance tests | Still open |
| ----- | --------------------------------------------------------------------- | ------------- | ------ | --------------------------------------------------- | ---------------- | ---------- |
| EDF-7 | Claim with approval, dispatch, decision, appeal, receipt and reversal | VERIFIED PASS | 1.0    | 29_claims.sql; browser test "guarantees and claims" |                  |            |

## Frontend and user experience (5 %)

| Id     | Acceptance criterion                                                   | Status                         | Points | Evidence                                                                                                                                                                 | Acceptance tests | Still open                                                           |
| ------ | ---------------------------------------------------------------------- | ------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- | -------------------------------------------------------------------- |
| EDF-12 | Works in the browser                                                   | VERIFIED PASS                  | 0.3    | Opened in the browser in the dark and the light theme, by keyboard, against the automatic WCAG rules, and on a phone: tests/screens/screens.spec.ts "support programmes" |                  |                                                                      |
| EDF-13 | A person of an organization has worked with the pages of the programme | EXTERNAL VERIFICATION REQUIRED | 0.0    | Tested with invented data only, in the browser tests                                                                                                                     |                  | The owner or a manager goes through the pages and says what is wrong |

## Reporting and reconciliation (5 %)

| Id    | Acceptance criterion                                               | Status        | Points | Evidence                                                                                                                   | Acceptance tests | Still open |
| ----- | ------------------------------------------------------------------ | ------------- | ------ | -------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| EDF-8 | Claimed, approved, refused, received and open amounts per currency | VERIFIED PASS | 0.5    | 29_claims.sql "money"; the overview; DOWNLOAD of all claims, of one claim and of the guarantees, tests/unit/papers.test.ts |                  |            |

## Testing and verification (10 %)

| Id    | Acceptance criterion                                                   | Status        | Points | Evidence                    | Acceptance tests | Still open |
| ----- | ---------------------------------------------------------------------- | ------------- | ------ | --------------------------- | ---------------- | ---------- |
| EDF-9 | Rights, wrong input, repeats, cuts and people working at the same time | VERIFIED PASS | 1.0    | tests/db/process/matrix.txt |                  |            |
