<!-- Made by `npm run scorecard` from functional.json. Do not edit by hand. -->

# QIZ: Qualifying industrial zones

Goods that enter the United States free of duty when enough of their value comes from the zone, Israel and the United States.

**9.0 of 10** (before: 0.0). Measured 2026-12-24 on releases 1 to 17 live, before that at commit `eeaeb7b`. Self-assessed: this is not a certification.

- Tables: `goods_services.origin_rule`, `goods_services.origin_scheme`, `cst.reg_source`, `cst.qiz_facility`, `cst.qiz_rule`, `cst.qiz_period`, `cst.qiz_entry`, `cst.last_day_notice`
- Code: `src/features/claims/components/Sources.tsx`, `src/features/qiz/`, `supabase/migrations/20261224033000_qiz_periods.sql`

## Database

| Id    | Requirement                                                 | Status        | Evidence                           | Still open |
| ----- | ----------------------------------------------------------- | ------------- | ---------------------------------- | ---------- |
| QIZ-1 | Factories, periods, shares per period and evidence are kept | VERIFIED PASS | 33_qiz.sql; test:tenant 0 problems |            |

## Logic

| Id    | Requirement                                                          | Status        | Evidence                                           | Still open |
| ----- | -------------------------------------------------------------------- | ------------- | -------------------------------------------------- | ---------- |
| QIZ-2 | Shares above, at and below the limit, with missing or ended evidence | VERIFIED PASS | 33_qiz.sql "V5.0 3": 12 checks with invented rules |            |

## Regulatory basis

| Id    | Requirement              | Status  | Evidence                                                                                                                                                                                                                                                                                                                 | Still open                                                                                                   |
| ----- | ------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| QIZ-3 | The shares have a source | PARTIAL | trade.gov/qiz-egypt: 35 %, 10.5 % and 11.7 %; the protocol of 2004 (Annex B): per company and calendar quarter, evidence within 15 days; the protocol is confirmed by the owner on 24 December 2026 (cst.reg_source.verified_on); 10.5 % since 1 January 2008: answer of the owner on 25 December 2026, and AmCham Egypt | A person has to confirm the page of the 10.5 % in the list of sources; talks of 2026 about the Israeli share |

## Automation

| Id    | Requirement                   | Status        | Evidence                                                                                                                                                                                                                                                                | Still open |
| ----- | ----------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| QIZ-4 | Warning before a period fails | VERIFIED PASS | cst.fn_last_days and the daily job customs-last-days, 37_last_days.sql: "the message names the paper, the day and what ends", "a day that moved is told again", "the messages of a day are sent once"; an open period that would fail also shows how many days are left |            |

## Reports

| Id    | Requirement             | Status        | Evidence                                                                     | Still open |
| ----- | ----------------------- | ------------- | ---------------------------------------------------------------------------- | ---------- |
| QIZ-5 | Statement of one period | VERIFIED PASS | CSV statement of a period with its rules and entries; tests/unit/qiz.test.ts |            |

## Tests

| Id    | Requirement | Status        | Evidence                                   | Still open |
| ----- | ----------- | ------------- | ------------------------------------------ | ---------- |
| QIZ-6 | Scenario 3  | VERIFIED PASS | 33_qiz.sql; browser test "qualified zones" |            |
