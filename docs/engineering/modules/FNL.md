<!-- Made by `npm run scorecard` from functional.json, acceptance.json and scenarios.json. Do not edit by hand. -->

# FNL: Final importation

Goods are bought in for the local market or for production: duty and VAT are paid for good. Only goods that were refused for good and left the country bring duty back.

**9.4 of 10**, target 10. Measured 2026-12-26 on release 42 (migration 20261226241000). Self-assessed: this is not a certification. A verified pass gives all points, a partial implementation half, a verified fail and what needs an external verification none. Every criterion counts, passed or open, at its published weight.

Before (programme V7.1) and now, by the formula until V7.1: 9.0 → **9.0**

What the programmes V7.0 to V7.2 corrected:

- The refund for refused goods has a rule of its own, no longer read from the drawback schemes (release 28)
- The whole way from the refusal to the closed refund is one test (release 32)
- A claim on an unconfirmed rule needs an approved exception (release 38)
- Refused goods are bound to their own import line (release 41)

- Tables: `cst.declaration`, `cst.declaration_tax`, `cst.quality_rejection`, `cst.rejection_settlement`, `cst.return_export`, `cst.return_departure`, `cst.claim`
- Code: `src/features/customs/`, `src/features/claims/`, `supabase/migrations/20261225060000_home_use_apart_from_drawback.sql`

## Database integrity and relationships (15 %)

| Id    | Acceptance criterion                                                                                                      | Status        | Points | Evidence                                                                                            | Acceptance tests          | Still open |
| ----- | ------------------------------------------------------------------------------------------------------------------------- | ------------- | ------ | --------------------------------------------------------------------------------------------------- | ------------------------- | ---------- |
| FNL-1 | Refused goods, their settlement with the supplier, their return and the proof that they left each have a row of their own | VERIFIED PASS | 0.8    | 46_home_use.sql                                                                                     | [15](../TEST_EVIDENCE.md) |            |
| FNL-2 | The regime of an import stays as it was when a part of it changes regime                                                  | VERIFIED PASS | 0.8    | 46_home_use.sql; 50_obligations.sql "60 kg stay in custody, and the first declaration is as it was" | [12](../TEST_EVIDENCE.md) |            |

## Classification and logic (15 %)

| Id     | Acceptance criterion                                                                                     | Status        | Points | Evidence                                                                                       | Acceptance tests                       | Still open |
| ------ | -------------------------------------------------------------------------------------------------------- | ------------- | ------ | ---------------------------------------------------------------------------------------------- | -------------------------------------- | ---------- |
| FNL-3  | An import for home use never gives ordinary drawback                                                     | VERIFIED PASS | 0.4    | 46_home_use.sql; 54_acceptance.sql                                                             | [2, 18, 51](../TEST_EVIDENCE.md)       |            |
| FNL-4  | A refund needs a final refusal, the permission, the return and the proof that the goods left             | VERIFIED PASS | 0.4    | 46_home_use.sql                                                                                | [13, 14, 16](../TEST_EVIDENCE.md)      |            |
| FNL-16 | Refused goods leave from the import line they came in with, 60 and then 40 of 100 and not 41             | VERIFIED PASS | 0.4    | 80_scenarios.sql                                                                               | [scenario 26](../SCENARIO_EVIDENCE.md) |            |
| FNL-17 | Sixteen kinds of open points with customs stand in one list, and each dispute has a case file that stays | VERIFIED PASS | 0.4    | 89_zzzzz_zzzzzzzzzzzzzzzz_compliance.sql; browser test "customs finance, disputes and reports" |                                        |            |

## Calculation accuracy (15 %)

| Id     | Acceptance criterion                                                         | Status        | Points | Evidence                            | Acceptance tests                      | Still open |
| ------ | ---------------------------------------------------------------------------- | ------------- | ------ | ----------------------------------- | ------------------------------------- | ---------- |
| FNL-5  | Duty and VAT are worked out from value and rate to the cent                  | VERIFIED PASS | 0.5    | 54_acceptance.sql                   | [1, 45](../TEST_EVIDENCE.md)          |            |
| FNL-6  | The refund is the share of the goods that were refused and left              | VERIFIED PASS | 0.5    | 46_home_use.sql                     | [13, 15](../TEST_EVIDENCE.md)         |            |
| FNL-14 | The refund stands on its own rule: another rule of drawback does not move it | VERIFIED PASS | 0.5    | 55_exposures.sql; 60_whole_ways.sql | [scenario 1](../SCENARIO_EVIDENCE.md) |            |

## Regulatory compliance (15 %)

| Id     | Acceptance criterion                                                                       | Status                | Points | Evidence                                                                                                  | Acceptance tests                       | Still open                                                          |
| ------ | ------------------------------------------------------------------------------------------ | --------------------- | ------ | --------------------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------- |
| FNL-7  | The refund for refused goods has a source                                                  | PARTIALLY IMPLEMENTED | 0.4    | Customs Law 207 of 2020, articles 37 and 62, read as Arabic text of a law firm: one year from the payment |                                        | Confirm the source; read the conditions in the executive regulation |
| FNL-15 | A claim on an unconfirmed rule is not sent without an exception approved by another person | VERIFIED PASS         | 0.8    | 69_currency_and_exceptions.sql                                                                            | [scenario 21](../SCENARIO_EVIDENCE.md) |                                                                     |

## Financial integrity (10 %)

| Id    | Acceptance criterion                                                                         | Status        | Points | Evidence                           | Acceptance tests              | Still open |
| ----- | -------------------------------------------------------------------------------------------- | ------------- | ------ | ---------------------------------- | ----------------------------- | ---------- |
| FNL-8 | The same goods are paid back once, and duty of a final import is not asked for a second time | VERIFIED PASS | 1.0    | 46_home_use.sql; 54_acceptance.sql | [17, 61](../TEST_EVIDENCE.md) |            |

## Workflow and automation (10 %)

| Id    | Acceptance criterion                                                                          | Status        | Points | Evidence                             | Acceptance tests | Still open |
| ----- | --------------------------------------------------------------------------------------------- | ------------- | ------ | ------------------------------------ | ---------------- | ---------- |
| FNL-9 | From the refusal to the claim each step has its paper, and a second person approves the claim | VERIFIED PASS | 1.0    | 46_home_use.sql; 41_claim_papers.sql |                  |            |

## Frontend and user experience (5 %)

| Id     | Acceptance criterion                                                        | Status                         | Points | Evidence                                                                                                                                                                    | Acceptance tests | Still open                                                           |
| ------ | --------------------------------------------------------------------------- | ------------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | -------------------------------------------------------------------- |
| FNL-10 | Works in the browser                                                        | VERIFIED PASS                  | 0.3    | Opened in the browser in the dark and the light theme, by keyboard, against the automatic WCAG rules, and on a phone: tests/screens/screens.spec.ts "guarantees and claims" |                  |                                                                      |
| FNL-11 | A person of an organization has worked with the pages of the programme V6.0 | EXTERNAL VERIFICATION REQUIRED | 0.0    | Tested with invented data only, in the browser tests                                                                                                                        |                  | The owner or a manager goes through the pages and says what is wrong |

## Reporting and reconciliation (5 %)

| Id     | Acceptance criterion                                                  | Status        | Points | Evidence                                                                                  | Acceptance tests | Still open |
| ------ | --------------------------------------------------------------------- | ------------- | ------ | ----------------------------------------------------------------------------------------- | ---------------- | ---------- |
| FNL-12 | Duty back for refused goods is a line of its own, apart from drawback | VERIFIED PASS | 0.5    | 46_home_use.sql "the claim is apart from drawback in the figures"; 53_trace_and_tower.sql |                  |            |

## Testing and verification (10 %)

| Id     | Acceptance criterion                                                                     | Status        | Points | Evidence                                                                 | Acceptance tests | Still open |
| ------ | ---------------------------------------------------------------------------------------- | ------------- | ------ | ------------------------------------------------------------------------ | ---------------- | ---------- |
| FNL-13 | Rights, wrong input, repeats, cuts and two people at once are tested for every operation | VERIFIED PASS | 1.0    | tests/db/process/matrix.txt and coverage.txt; test:tenant and test:roles |                  |            |
