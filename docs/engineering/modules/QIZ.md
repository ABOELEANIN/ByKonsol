<!-- Made by `npm run scorecard` from functional.json, acceptance.json and scenarios.json. Do not edit by hand. -->

# QIZ: Qualifying industrial zones

Goods that enter the United States free of duty when enough of their value comes from the zone, Israel and the United States.

**9.8 of 10**, target 10. Measured 2026-12-26 on release 42 (migration 20261226241000). Self-assessed: this is not a certification. A verified pass gives all points, a partial implementation half, a verified fail and what needs an external verification none. Every criterion counts, passed or open, at its published weight.

Before (programme V7.1) and now, by the formula until V7.1: 9.8 → **9.8**

What the programmes V7.0 to V7.2 corrected:

- Lists with search, order, own views and download (release 31)
- Every source has a status and a review pack (release 39)
- Its figures are tried again on the page of compliance tests (release 41)

- Tables: `goods_services.origin_rule`, `goods_services.origin_scheme`, `cst.reg_source`, `cst.qiz_facility`, `cst.qiz_rule`, `cst.qiz_period`, `cst.qiz_entry`, `cst.last_day_notice`, `cst.qiz_product`, `cst.qiz_address`, `cst.qiz_invoice`, `cst.qiz_check`
- Code: `src/features/claims/components/Sources.tsx`, `src/features/qiz/`, `supabase/migrations/20261224033000_qiz_periods.sql`, `supabase/migrations/20270102050000_trade_agreements_and_origin.sql`

## Database integrity and relationships (15 %)

| Id    | Acceptance criterion                                        | Status        | Points | Evidence                           | Acceptance tests | Still open |
| ----- | ----------------------------------------------------------- | ------------- | ------ | ---------------------------------- | ---------------- | ---------- |
| QIZ-1 | Factories, periods, shares per period and evidence are kept | VERIFIED PASS | 1.5    | 33_qiz.sql; test:tenant 0 problems |                  |            |

## Classification and logic (15 %)

| Id     | Acceptance criterion                                                                                    | Status        | Points | Evidence                                                                                              | Acceptance tests          | Still open |
| ------ | ------------------------------------------------------------------------------------------------------- | ------------- | ------ | ----------------------------------------------------------------------------------------------------- | ------------------------- | ---------- |
| QIZ-7  | The same export can carry its support, its zone entry and its origin, each by its own rules             | VERIFIED PASS | 0.8    | 54_acceptance.sql                                                                                     | [51](../TEST_EVIDENCE.md) |            |
| QIZ-12 | Eligible products, approved addresses, the maker and the chain of invoices are checked for every export | VERIFIED PASS | 0.8    | 89_zzzzz_zzzzzzzzzzzzz_agreements.sql; tab EXCEPTIONS on /customs/qiz; browser test "qualified zones" |                           |            |

## Calculation accuracy (15 %)

| Id     | Acceptance criterion                                                 | Status        | Points | Evidence                                           | Acceptance tests | Still open |
| ------ | -------------------------------------------------------------------- | ------------- | ------ | -------------------------------------------------- | ---------------- | ---------- |
| QIZ-2  | Shares above, at and below the limit, with missing or ended evidence | VERIFIED PASS | 0.8    | 33_qiz.sql "V5.0 3": 12 checks with invented rules |                  |            |
| QIZ-13 | A period by the cost of production                                   | VERIFIED PASS | 0.8    | 89_zzzzz_zzzzzzzzzzzzz_agreements.sql              |                  |            |

## Regulatory compliance (15 %)

| Id     | Acceptance criterion                                                                                   | Status        | Points | Evidence                                                                                                                                                                                                                                                                                                                                                                                      | Acceptance tests | Still open |
| ------ | ------------------------------------------------------------------------------------------------------ | ------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| QIZ-3  | The shares have a source                                                                               | VERIFIED PASS | 0.8    | trade.gov/qiz-egypt: 35 %, 10.5 % and 11.7 %; the protocol of 2004 (Annex B): per company and calendar quarter, evidence within 15 days; the protocol is confirmed by the owner on 24 December 2026 (cst.reg_source.verified_on); 10.5 % since 1 January 2008: answer of the owner on 25 December 2026, and AmCham Egypt, confirmed by the owner on the same day (cst.reg_source.verified_on) |                  |            |
| QIZ-11 | The status of its legal sources and the missing papers are followed in the app, apart from the program | VERIFIED PASS | 0.8    | 71_rule_evidence.sql                                                                                                                                                                                                                                                                                                                                                                          |                  |            |

## Financial integrity (10 %)

| Id    | Acceptance criterion               | Status        | Points | Evidence                                                                              | Acceptance tests | Still open |
| ----- | ---------------------------------- | ------------- | ------ | ------------------------------------------------------------------------------------- | ---------------- | ---------- |
| QIZ-8 | An invoice counts once in a period | VERIFIED PASS | 1.0    | 33_qiz.sql; tests/db/process/concurrent.sh "the same invoice counts once in a period" |                  |            |

## Workflow and automation (10 %)

| Id    | Acceptance criterion          | Status        | Points | Evidence                                                                                                                                                                                                                                                                | Acceptance tests | Still open |
| ----- | ----------------------------- | ------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| QIZ-4 | Warning before a period fails | VERIFIED PASS | 1.0    | cst.fn_last_days and the daily job customs-last-days, 37_last_days.sql: "the message names the paper, the day and what ends", "a day that moved is told again", "the messages of a day are sent once"; an open period that would fail also shows how many days are left |                  |            |

## Frontend and user experience (5 %)

| Id     | Acceptance criterion                                                   | Status                         | Points | Evidence                                                                                                                                                              | Acceptance tests | Still open                                                           |
| ------ | ---------------------------------------------------------------------- | ------------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | -------------------------------------------------------------------- |
| QIZ-9  | Works in the browser                                                   | VERIFIED PASS                  | 0.3    | Opened in the browser in the dark and the light theme, by keyboard, against the automatic WCAG rules, and on a phone: tests/screens/screens.spec.ts "qualified zones" |                  |                                                                      |
| QIZ-10 | A person of an organization has worked with the pages of the programme | EXTERNAL VERIFICATION REQUIRED | 0.0    | Tested with invented data only, in the browser tests                                                                                                                  |                  | The owner or a manager goes through the pages and says what is wrong |

## Reporting and reconciliation (5 %)

| Id    | Acceptance criterion    | Status        | Points | Evidence                                                                     | Acceptance tests | Still open |
| ----- | ----------------------- | ------------- | ------ | ---------------------------------------------------------------------------- | ---------------- | ---------- |
| QIZ-5 | Statement of one period | VERIFIED PASS | 0.5    | CSV statement of a period with its rules and entries; tests/unit/qiz.test.ts |                  |            |

## Testing and verification (10 %)

| Id    | Acceptance criterion | Status        | Points | Evidence                                   | Acceptance tests | Still open |
| ----- | -------------------- | ------------- | ------ | ------------------------------------------ | ---------------- | ---------- |
| QIZ-6 | Scenario 3           | VERIFIED PASS | 1.0    | 33_qiz.sql; browser test "qualified zones" |                  |            |
