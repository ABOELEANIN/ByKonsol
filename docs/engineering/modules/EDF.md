<!-- Made by `npm run scorecard` from functional.json. Do not edit by hand. -->

# EDF: Export support

A share of the export value that a support programme pays back.

**8.0 of 10** (before: 0.0). Measured 2026-12-24 on releases 1 to 9 live (guarantees and claims, zones, proof of origin, landed cost, qualified zones, what goes together, programmes and licences, production in the zones, messages before a last day); 10 (reports to print and export), 11 (more ways to divide landed cost) and 12 (goods exported again) tested, not live, before that at commit `eeaeb7b`. Self-assessed: this is not a certification.

- Tables: `cst.claim`, `cst.claim_line`, `cst.claim_event`, `cst.declaration_line`, `cst.regime_pair`, `cst.support_programme`, `cst.support_rate`
- Code: `src/features/claims/`, `src/features/customs/components/custody/`, `supabase/migrations/20261223233000_guarantees_and_claims.sql`, `supabase/migrations/20261224063000_programmes_and_licences.sql`

## Database

| Id    | Requirement                                                      | Status        | Evidence                                                                                                                                                                     | Still open |
| ----- | ---------------------------------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| EDF-1 | Claims per programme with value, rate and amount per export line | VERIFIED PASS | 29_claims.sql; test:tenant 0 problems                                                                                                                                        |            |
| EDF-2 | Programmes with rates, ceilings and last days                    | VERIFIED PASS | cst.support_programme and support_rate, 35_papers.sql; a claim takes only the rate of its HS code, exports of its days, and never more than the limit. The list starts empty |            |

## Logic

| Id    | Requirement                                                                                        | Status        | Evidence                                                                                                                      | Still open |
| ----- | -------------------------------------------------------------------------------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------- |
| EDF-3 | 500,000 claimed, 450,000 approved, 300,000 received leaves 150,000 to receive and 50,000 undecided | VERIFIED PASS | 29_claims.sql "V5.0 4"; tests/unit/claims.test.ts                                                                             |            |
| EDF-4 | The same export value is claimed once in a programme                                               | VERIFIED PASS | 29_claims.sql "claims"                                                                                                        |            |
| EDF-5 | Exports of free zones are left out                                                                 | VERIFIED PASS | 35_papers.sql: a programme that leaves out zones refuses the export, whichever comes first; browser test "support programmes" |            |

## Regulatory basis

| Id    | Requirement                                  | Status | Evidence                                                                                                           | Still open                                                               |
| ----- | -------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| EDF-6 | Rates, ceilings and conditions have a source | FAILED | Newspapers name figures and disagree about free zones; a law firm names 40 % added value for the earlier programme | Decision of the Export Development Fund with rates, limits and last days |

## Automation

| Id    | Requirement                                                           | Status        | Evidence                                            | Still open |
| ----- | --------------------------------------------------------------------- | ------------- | --------------------------------------------------- | ---------- |
| EDF-7 | Claim with approval, dispatch, decision, appeal, receipt and reversal | VERIFIED PASS | 29_claims.sql; browser test "guarantees and claims" |            |

## Reports

| Id    | Requirement                                                        | Status        | Evidence                                                                                                                   | Still open |
| ----- | ------------------------------------------------------------------ | ------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------- |
| EDF-8 | Claimed, approved, refused, received and open amounts per currency | VERIFIED PASS | 29_claims.sql "money"; the overview; DOWNLOAD of all claims, of one claim and of the guarantees, tests/unit/papers.test.ts |            |

## Tests

| Id    | Requirement                                                            | Status        | Evidence                    | Still open |
| ----- | ---------------------------------------------------------------------- | ------------- | --------------------------- | ---------- |
| EDF-9 | Rights, wrong input, repeats, cuts and people working at the same time | VERIFIED PASS | tests/db/process/matrix.txt |            |
