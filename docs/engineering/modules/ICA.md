<!-- Made by `npm run scorecard` from functional.json, acceptance.json and scenarios.json. Do not edit by hand. -->

# ICA: Industrial control

How much material a product may use: what the organization expects, what it submitted, what the authority accepted, and what was really used.

**9.0 of 10**, target 10. Measured 2026-12-26 on release 42 (migration 20261226241000). Self-assessed: this is not a certification. A verified pass gives all points, a partial implementation half, a verified fail and what needs an external verification none. Every criterion counts, passed or open, at its published weight.

Before (programme V7.1) and now, by the formula until V7.1: 9.0 → **9.0**

What the programmes V7.0 to V7.2 corrected:

- Orders without accepted figures on their day are listed on the control tower (release 32)
- New figures in the middle of a year leave earlier production as it was: tested through the yearly report (release 32)
- One factory order with several imports needs approved shares (release 37)
- Work roles for quality and factory people (release 39)
- The yearly report is made in the background (release 42)

- Tables: `cst.norm`, `cst.norm_line`, `cst.loss_kind`, `cst.loss_treatment`, `cst.paper`, `cst.bom_use`, `cst.making_order`, `cst.making_move`, `cst.norm_dispute`, `cst.norm_dispute_event`
- Code: `src/features/industrial/`, `supabase/migrations/20261225104500_industrial_control_authority.sql`

## Database integrity and relationships (15 %)

| Id     | Acceptance criterion                                                                  | Status        | Points | Evidence                                     | Acceptance tests                      | Still open |
| ------ | ------------------------------------------------------------------------------------- | ------------- | ------ | -------------------------------------------- | ------------------------------------- | ---------- |
| ICA-1  | Four layers of figures: own, submitted, accepted and actual; none writes over another | VERIFIED PASS | 0.5    | 48_industrial_control.sql; 54_acceptance.sql | [53, 54](../TEST_EVIDENCE.md)         |            |
| ICA-2  | Each version has its days, and a factory can have figures of its own                  | VERIFIED PASS | 0.5    | 48_industrial_control.sql; 54_acceptance.sql | [31, 32, 58](../TEST_EVIDENCE.md)     |            |
| ICA-15 | New accepted figures change nothing of what was made before them                      | VERIFIED PASS | 0.5    | 60_whole_ways.sql                            | [scenario 8](../SCENARIO_EVIDENCE.md) |            |

## Classification and logic (15 %)

| Id     | Acceptance criterion                                                                     | Status        | Points | Evidence                  | Acceptance tests                      | Still open |
| ------ | ---------------------------------------------------------------------------------------- | ------------- | ------ | ------------------------- | ------------------------------------- | ---------- |
| ICA-3  | Figures count as accepted only with the number and the document of the authority         | VERIFIED PASS | 0.5    | 48_industrial_control.sql | [59](../TEST_EVIDENCE.md)             |            |
| ICA-4  | Kinds of loss are compared one by one, also when the total is the same                   | VERIFIED PASS | 0.5    | 54_acceptance.sql         | [57](../TEST_EVIDENCE.md)             |            |
| ICA-14 | Accepted figures say nothing about the import approval; production without them is named | VERIFIED PASS | 0.5    | 60_whole_ways.sql         | [scenario 8](../SCENARIO_EVIDENCE.md) |            |

## Calculation accuracy (15 %)

| Id     | Acceptance criterion                                                                         | Status        | Points | Evidence                  | Acceptance tests                       | Still open |
| ------ | -------------------------------------------------------------------------------------------- | ------------- | ------ | ------------------------- | -------------------------------------- | ---------- |
| ICA-5  | Loss on the net or the gross quantity, yields of several stages                              | VERIFIED PASS | 0.5    | 48_industrial_control.sql | [24, 25, 29](../TEST_EVIDENCE.md)      |            |
| ICA-6  | Mass balance: what came in is product, scrap, waste, loss, or named as not explained         | VERIFIED PASS | 0.5    | 54_acceptance.sql         | [27, 28, 30](../TEST_EVIDENCE.md)      |            |
| ICA-16 | Without an approved share an order made from several imports gives no final quantity or duty | VERIFIED PASS | 0.5    | 68_shared_orders.sql      | [scenario 19](../SCENARIO_EVIDENCE.md) |            |

## Regulatory compliance (15 %)

| Id    | Acceptance criterion                                    | Status                | Points | Evidence                                                                       | Acceptance tests | Still open                                                                       |
| ----- | ------------------------------------------------------- | --------------------- | ------ | ------------------------------------------------------------------------------ | ---------------- | -------------------------------------------------------------------------------- |
| ICA-7 | That an authority sets the shares of waste has a source | PARTIALLY IMPLEMENTED | 0.8    | Customs Law 207 of 2020, articles 33 and 36, read as Arabic text of a law firm |                  | Confirm the source; read the decision that names the authority and its procedure |

## Financial integrity (10 %)

| Id    | Acceptance criterion                                                                | Status        | Points | Evidence          | Acceptance tests                      | Still open |
| ----- | ----------------------------------------------------------------------------------- | ------------- | ------ | ----------------- | ------------------------------------- | ---------- |
| ICA-8 | What is over the accepted quantity is counted once, and no product pays for another | VERIFIED PASS | 1.0    | 54_acceptance.sql | [26, 56, 60, 68](../TEST_EVIDENCE.md) |            |

## Workflow and automation (10 %)

| Id     | Acceptance criterion                                                                         | Status        | Points | Evidence                  | Acceptance tests                       | Still open |
| ------ | -------------------------------------------------------------------------------------------- | ------------- | ------ | ------------------------- | -------------------------------------- | ---------- |
| ICA-9  | Submission, answer, difference and its discussion are steps with a day, a person and a paper | VERIFIED PASS | 0.5    | 48_industrial_control.sql |                                        |            |
| ICA-17 | A long yearly report with figures of the authority goes on after a fault                     | VERIFIED PASS | 0.5    | 77_background_report.sql  | [scenario 32](../SCENARIO_EVIDENCE.md) |            |

## Frontend and user experience (5 %)

| Id     | Acceptance criterion                                                        | Status                         | Points | Evidence                                                                                                                                                                 | Acceptance tests | Still open                                                           |
| ------ | --------------------------------------------------------------------------- | ------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- | -------------------------------------------------------------------- |
| ICA-10 | Works in the browser                                                        | VERIFIED PASS                  | 0.3    | Opened in the browser in the dark and the light theme, by keyboard, against the automatic WCAG rules, and on a phone: tests/screens/screens.spec.ts "industrial control" |                  |                                                                      |
| ICA-11 | A person of an organization has worked with the pages of the programme V6.0 | EXTERNAL VERIFICATION REQUIRED | 0.0    | Tested with invented data only, in the browser tests                                                                                                                     |                  | The owner or a manager goes through the pages and says what is wrong |

## Reporting and reconciliation (5 %)

| Id     | Acceptance criterion                                 | Status        | Points | Evidence                                     | Acceptance tests          | Still open |
| ------ | ---------------------------------------------------- | ------------- | ------ | -------------------------------------------- | ------------------------- | ---------- |
| ICA-12 | Own, accepted and real use side by side for a period | VERIFIED PASS | 0.5    | 48_industrial_control.sql; 54_acceptance.sql | [54](../TEST_EVIDENCE.md) |            |

## Testing and verification (10 %)

| Id     | Acceptance criterion                                                                     | Status        | Points | Evidence                                                                 | Acceptance tests | Still open |
| ------ | ---------------------------------------------------------------------------------------- | ------------- | ------ | ------------------------------------------------------------------------ | ---------------- | ---------- |
| ICA-13 | Rights, wrong input, repeats, cuts and two people at once are tested for every operation | VERIFIED PASS | 1.0    | tests/db/process/matrix.txt and coverage.txt; test:tenant and test:roles |                  |            |
