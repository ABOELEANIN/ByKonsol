<!-- Made by `npm run scorecard` from functional.json. Do not edit by hand. -->

# EDF: Export support

A share of the export value that a support programme pays back.

**6.2 of 10** (before: 0.0). Measured 2026-12-24 on the branch of releases 1 to 4 (guarantees and claims, zones, proof of origin, landed cost), tested, not live, before that at commit `eeaeb7b`. Self-assessed: this is not a certification.

- Tables: `cst.claim`, `cst.claim_line`, `cst.claim_event`, `cst.declaration_line`, `cst.regime_pair`
- Code: `src/features/claims/`, `src/features/customs/components/custody/`, `supabase/migrations/20261223233000_guarantees_and_claims.sql`

## Database

| Id    | Requirement                                                      | Status        | Evidence                              | Still open                                          |
| ----- | ---------------------------------------------------------------- | ------------- | ------------------------------------- | --------------------------------------------------- |
| EDF-1 | Claims per programme with value, rate and amount per export line | VERIFIED PASS | 29_claims.sql; test:tenant 0 problems |                                                     |
| EDF-2 | Programmes with rates, ceilings and last days                    | FAILED        | The rate is typed in the claim        | Table of programmes, filled from papers of the Fund |

## Logic

| Id    | Requirement                                                                                        | Status        | Evidence                                                                                                      | Still open                      |
| ----- | -------------------------------------------------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| EDF-3 | 500,000 claimed, 450,000 approved, 300,000 received leaves 150,000 to receive and 50,000 undecided | VERIFIED PASS | 29_claims.sql "V5.0 4"; tests/unit/claims.test.ts                                                             |                                 |
| EDF-4 | The same export value is claimed once in a programme                                               | VERIFIED PASS | 29_claims.sql "claims"                                                                                        |                                 |
| EDF-5 | Exports of free zones are left out                                                                 | PARTIAL       | 34_pairs.sql: as soon as the list says that EDF and a free zone exclude each other, the second one is refused | The legal source of that answer |

## Regulatory basis

| Id    | Requirement                                  | Status | Evidence                                                                         | Still open                            |
| ----- | -------------------------------------------- | ------ | -------------------------------------------------------------------------------- | ------------------------------------- |
| EDF-6 | Rates, ceilings and conditions have a source | FAILED | State Information Service: no rate on the page. No source for 40 % local content | Papers of the Export Development Fund |

## Automation

| Id    | Requirement                                                           | Status        | Evidence                                            | Still open |
| ----- | --------------------------------------------------------------------- | ------------- | --------------------------------------------------- | ---------- |
| EDF-7 | Claim with approval, dispatch, decision, appeal, receipt and reversal | VERIFIED PASS | 29_claims.sql; browser test "guarantees and claims" |            |

## Reports

| Id    | Requirement                                                        | Status  | Evidence                            | Still open                 |
| ----- | ------------------------------------------------------------------ | ------- | ----------------------------------- | -------------------------- |
| EDF-8 | Claimed, approved, refused, received and open amounts per currency | PARTIAL | 29_claims.sql "money"; the overview | No list to print or export |

## Tests

| Id    | Requirement                                                            | Status        | Evidence                    | Still open |
| ----- | ---------------------------------------------------------------------- | ------------- | --------------------------- | ---------- |
| EDF-9 | Rights, wrong input, repeats, cuts and people working at the same time | VERIFIED PASS | tests/db/process/matrix.txt |            |
