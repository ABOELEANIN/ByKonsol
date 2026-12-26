<!-- Made by `npm run scorecard` from functional.json, acceptance.json and scenarios.json. Do not edit by hand. -->

# DRW: Drawback

Duty that was paid on materials is claimed back after the products are exported.

**9.8 of 10**, target 10. Measured 2026-12-26 on release 42 (migration 20261226241000). Self-assessed: this is not a certification. A verified pass gives all points, a partial implementation half, a verified fail and what needs an external verification none. Every criterion counts, passed or open, at its published weight.

Before (programme V7.1) and now, by the formula until V7.1: 9.8 → **9.8**

What the programmes V7.0 to V7.2 corrected:

- A drawback import has differences of its own in the yearly report (release 28)
- Random imports, claims and payments are tested (release 32)
- A claim on an unconfirmed rule needs an approved exception (release 38)
- Giving back a guarantee needs a second person (release 39)
- What is declared for export is bound to its order and shipment (release 41)

- Tables: `cst.declaration_tax`, `cst.claim`, `cst.claim_line`, `cst.claim_event`, `goods_services.export_consumption_alloc`, `goods_services.entitlement_scheme`, `cst.regime_pair`, `cst.return_export`
- Code: `src/features/claims/`, `src/features/customs/components/custody/`, `supabase/migrations/20261223233000_guarantees_and_claims.sql`, `supabase/migrations/20261224143000_goods_returned_abroad.sql`

## Database integrity and relationships (15 %)

| Id    | Acceptance criterion                                                   | Status        | Points | Evidence                              | Acceptance tests | Still open |
| ----- | ---------------------------------------------------------------------- | ------------- | ------ | ------------------------------------- | ---------------- | ---------- |
| DRW-1 | Duty really paid is kept beside the estimate, with the customs receipt | VERIFIED PASS | 0.8    | 29_claims.sql "duty paid"             |                  |            |
| DRW-2 | Claims with lines and a history that is only added to                  | VERIFIED PASS | 0.8    | 29_claims.sql; test:tenant 0 problems |                  |            |

## Classification and logic (15 %)

| Id     | Acceptance criterion                                                   | Status        | Points | Evidence                                                                                                                                                                                                                                         | Acceptance tests                       | Still open |
| ------ | ---------------------------------------------------------------------- | ------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- | ---------- |
| DRW-4  | Only goods used in an export that customs released prove a claim       | VERIFIED PASS | 0.5    | 29_claims.sql "claims"                                                                                                                                                                                                                           |                                        |            |
| DRW-5  | Foreign goods that are exported again unchanged (article 37)           | VERIFIED PASS | 0.5    | cst.return_export, cst.fn_returns, tab EXPORTED AGAIN; 40_returned.sql: "300 of 1,000 released abroad give back 30,000 of 100,000", "the last day is one year after the payment, and is among the deadlines", "the same goods never count twice" |                                        |            |
| DRW-17 | Material counts for drawback once: as sold goods or as goods sent back | VERIFIED PASS | 0.5    | 73_sources.sql, 80_scenarios.sql                                                                                                                                                                                                                 | [scenario 26](../SCENARIO_EVIDENCE.md) |            |

## Calculation accuracy (15 %)

| Id     | Acceptance criterion                                                                 | Status        | Points | Evidence                                                                               | Acceptance tests            | Still open |
| ------ | ------------------------------------------------------------------------------------ | ------------- | ------ | -------------------------------------------------------------------------------------- | --------------------------- | ---------- |
| DRW-3  | Of 100,000 paid, 40,000 and 35,000 claimed leaves 25,000, and 30,000 more is refused | VERIFIED PASS | 0.5    | 29_claims.sql "V5.0 2"; tests/db/process/concurrent.sh for two people at the same time |                             |            |
| DRW-11 | 600 of 1,000 kg exported give back 60,000 of 100,000                                 | VERIFIED PASS | 0.5    | 54_acceptance.sql                                                                      | [3, 4](../TEST_EVIDENCE.md) |            |
| DRW-15 | With random imports, claims and payments nothing gives back more than was paid       | VERIFIED PASS | 0.5    | 59_random_years.sql                                                                    |                             |            |

## Regulatory compliance (15 %)

| Id    | Acceptance criterion                 | Status        | Points | Evidence                                                                                                                                                                                                                                             | Acceptance tests | Still open |
| ----- | ------------------------------------ | ------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| DRW-6 | The period of 18 months has a source | VERIFIED PASS | 1.5    | Customs Law 207 of 2020, article 36, in a translation; EG-DRW has 18 months and up to 12 more; extra months only with the decree of the Minister of Finance: 43_answers.sql; confirmed by the owner on 24 December 2026 (cst.reg_source.verified_on) |                  |            |

## Financial integrity (10 %)

| Id     | Acceptance criterion                                                           | Status        | Points | Evidence                         | Acceptance tests                  | Still open |
| ------ | ------------------------------------------------------------------------------ | ------------- | ------ | -------------------------------- | --------------------------------- | ---------- |
| DRW-12 | VAT is not in the drawback, and never more is claimed than was paid and proven | VERIFIED PASS | 0.5    | 54_acceptance.sql; 29_claims.sql | [39, 48, 63](../TEST_EVIDENCE.md) |            |
| DRW-16 | Giving back a guarantee needs the word of a second person                      | VERIFIED PASS | 0.5    | 70_work_roles.sql                |                                   |            |

## Workflow and automation (10 %)

| Id    | Acceptance criterion                                                                                | Status        | Points | Evidence                                                                                                                                                                                          | Acceptance tests | Still open |
| ----- | --------------------------------------------------------------------------------------------------- | ------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| DRW-7 | Claim with approval by a second person, dispatch, decision, appeal, receipt, write-off and reversal | VERIFIED PASS | 0.5    | 29_claims.sql; browser test "guarantees and claims"                                                                                                                                               |                  |            |
| DRW-8 | The claim fills itself with every line that is proven                                               | VERIFIED PASS | 0.5    | CLAIM ALL THAT IS PROVEN fills every line in one currency; the claim is printed; browser test "duty back: goods that left again unchanged are recorded, and one button claims all that is proven" |                  |            |

## Frontend and user experience (5 %)

| Id     | Acceptance criterion                                                   | Status                         | Points | Evidence                                                                                                                                                        | Acceptance tests | Still open                                                           |
| ------ | ---------------------------------------------------------------------- | ------------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | -------------------------------------------------------------------- |
| DRW-13 | Works in the browser                                                   | VERIFIED PASS                  | 0.3    | Opened in the browser in the dark and the light theme, by keyboard, against the automatic WCAG rules, and on a phone: tests/screens/screens.spec.ts "duty back" |                  |                                                                      |
| DRW-14 | A person of an organization has worked with the pages of the programme | EXTERNAL VERIFICATION REQUIRED | 0.0    | Tested with invented data only, in the browser tests                                                                                                            |                  | The owner or a manager goes through the pages and says what is wrong |

## Reporting and reconciliation (5 %)

| Id    | Acceptance criterion                                               | Status        | Points | Evidence                                                                                                                              | Acceptance tests | Still open |
| ----- | ------------------------------------------------------------------ | ------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| DRW-9 | Claimed, approved, refused, received and open amounts per currency | VERIFIED PASS | 0.5    | tab REPORTS: totals per currency and every claim, with PRINT and DOWNLOAD; tests/unit/reports.test.ts "adds up per kind and currency" |                  |            |

## Testing and verification (10 %)

| Id     | Acceptance criterion                                                   | Status        | Points | Evidence                    | Acceptance tests | Still open |
| ------ | ---------------------------------------------------------------------- | ------------- | ------ | --------------------------- | ---------------- | ---------- |
| DRW-10 | Rights, wrong input, repeats, cuts and people working at the same time | VERIFIED PASS | 1.0    | tests/db/process/matrix.txt |                  |            |
