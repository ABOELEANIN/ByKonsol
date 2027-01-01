<!-- Made by `npm run scorecard` from functional.json, acceptance.json and scenarios.json. Do not edit by hand. -->

# LCM: Landed cost

All cost of bringing goods in, divided over the goods.

**9.8 of 10**, target 10. Measured 2026-12-26 on release 42 (migration 20261226241000). Self-assessed: this is not a certification. A verified pass gives all points, a partial implementation half, a verified fail and what needs an external verification none. Every criterion counts, passed or open, at its published weight.

Before (programme V7.1) and now, by the formula until V7.1: 9.8 → **9.8**

What the programmes V7.0 to V7.2 corrected:

- The assessment of customs prepares the adjustment by itself, once (release 28)
- Finance is reminded, and an adjustment is reconciled only by an entry read in from the books (release 30)
- Settlements in other currencies with approved rates, and the books compared account by account (release 38)
- Container days are counted every night (release 40)
- Exchange differences in the books, and every amount of an import line beside them (release 42)

- Tables: `goods_services.landed_charge`, `goods_services.landed_run`, `goods_services.landed_allocation`, `goods_services.charge_type`, `ops.consignment_unit`, `cst.declaration_tax`, `cst.cost_adjustment`, `cst.cost_adjustment_part`, `cst.cost_adjustment_lot`, `cst.cost_adjustment_event`, `cst.obligation_treatment`
- Code: `src/features/landed/`, `supabase/migrations/20261224023000_landed_cost.sql`, `tests/db/process/32_landed.sql`, `src/features/adjustments/`, `supabase/migrations/20261225143000_landed_cost_adjustments.sql`

## Database integrity and relationships (15 %)

| Id    | Acceptance criterion                                                    | Status        | Points | Evidence                                                                                                                              | Acceptance tests | Still open |
| ----- | ----------------------------------------------------------------------- | ------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| LCM-1 | Charges, runs and divided amounts are kept                              | VERIFIED PASS | 0.8    | test:tenant 0 problems; a cost is taken back with an opposite line, both stay                                                         |                  |            |
| LCM-9 | Budgeted, quoted, committed and accrued cost beside estimate and actual | VERIFIED PASS | 0.8    | 39_landed_ways.sql: budget, quote, estimate, ordered, owed and actual; only the most certain one counts, and the budget stays visible |                  |            |

## Classification and logic (15 %)

| Id     | Acceptance criterion                                                                                           | Status        | Points | Evidence                                   | Acceptance tests              | Still open |
| ------ | -------------------------------------------------------------------------------------------------------------- | ------------- | ------ | ------------------------------------------ | ----------------------------- | ---------- |
| LCM-12 | An adjustment after a settlement keeps the first cost and stands beside it                                     | VERIFIED PASS | 0.5    | 52_landed_adjustments.sql                  | [47, 83](../TEST_EVIDENCE.md) |            |
| LCM-27 | The customs value of a line has its method, additions, deductions and papers                                   | VERIFIED PASS | 0.5    | 89_zzzzz_zzzzzzzzzzzzzzz_finance.sql       |                               |            |
| LCM-30 | An assessment, a new invoice and a released import without costs are on OPEN STEPS until a person did the step | VERIFIED PASS | 0.5    | 89_zzzzz_zzzzzzzzzzzzzzzzzzz_reminders.sql |                               |            |

## Calculation accuracy (15 %)

| Id     | Acceptance criterion                                                                                      | Status        | Points | Evidence                                                                                                                                                        | Acceptance tests                      | Still open |
| ------ | --------------------------------------------------------------------------------------------------------- | ------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ---------- |
| LCM-2  | A cost of 100,000 divided 60, 30 and 10 % over the goods                                                  | VERIFIED PASS | 0.2    | 32_landed.sql "7: freight of 100,000"; the cents of an uneven division go to one lot                                                                            |                                       |            |
| LCM-3  | Container days: 100 a day, 5 free days, back on day 8 and 12 makes 1,000                                  | VERIFIED PASS | 0.2    | 32_landed.sql "7: two containers"; a container that is not back takes no day of another; MY MAP uses the same count                                             |                                       |            |
| LCM-8  | Division by container, TEU, order or a mix, and one invoice over several consignments                     | VERIFIED PASS | 0.2    | 39_landed_ways.sql: containers, TEU, orders and a mix of 60 and 40 %; one invoice over two consignments, taken back as a whole; tests/unit/customsPages.test.ts |                                       |            |
| LCM-13 | 1,000,000 becomes 1,100,000, and 120,520 paid is divided without losing a cent                            | VERIFIED PASS | 0.2    | 52_landed_adjustments.sql                                                                                                                                       | [82, 83, 84, 85](../TEST_EVIDENCE.md) |            |
| LCM-22 | The days of containers that are out are counted every night, once, and only for costs that a person added | VERIFIED PASS | 0.2    | 72_parts_and_days.sql                                                                                                                                           |                                       |            |
| LCM-26 | Anti-dumping and safeguard duty come on top of the duty and count for VAT                                 | VERIFIED PASS | 0.2    | 89_zzzzz_zzzzzzzzzzzzzzz_finance.sql                                                                                                                            |                                       |            |
| LCM-29 | Key figures and reports are read from the records; a figure without its data is never zero                | VERIFIED PASS | 0.2    | 89_zzzzz_zzzzzzzzzzzzzzzzzz_dashboard.sql                                                                                                                       |                                       |            |

## Regulatory compliance (15 %)

| Id    | Acceptance criterion                                                     | Status        | Points | Evidence                                                                                                                                                                      | Acceptance tests | Still open |
| ----- | ------------------------------------------------------------------------ | ------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| LCM-4 | Duty is taken from the declaration and never counted twice with a refund | VERIFIED PASS | 1.5    | 32_landed.sql "7: a duty that came back", "7: suspended duty"; a missing duty leaves the total empty; confirmed by the owner on 24 December 2026 (cst.reg_source.verified_on) |                  |            |

## Financial integrity (10 %)

| Id     | Acceptance criterion                                                                                                | Status        | Points | Evidence                                                                                   | Acceptance tests                          | Still open |
| ------ | ------------------------------------------------------------------------------------------------------------------- | ------------- | ------ | ------------------------------------------------------------------------------------------ | ----------------------------------------- | ---------- |
| LCM-14 | Finance chooses the treatment, a second person approves, the entry in the books belongs to one adjustment           | VERIFIED PASS | 0.2    | 52_landed_adjustments.sql; 54_acceptance.sql                                               | [86, 87, 99](../TEST_EVIDENCE.md)         |            |
| LCM-15 | A cost with unknown duty is not final                                                                               | VERIFIED PASS | 0.2    | 46_home_use.sql; 32_landed.sql                                                             | [42, 46](../TEST_EVIDENCE.md)             |            |
| LCM-21 | An adjustment is reconciled only by an entry read in from the books                                                 | VERIFIED PASS | 0.2    | 57_guarantees_finance_support.sql                                                          | [scenario 3, 12](../SCENARIO_EVIDENCE.md) |            |
| LCM-23 | An adjustment in another currency keeps the amount of customs beside the amount of the books, with an approved rate | VERIFIED PASS | 0.2    | 69_currency_and_exceptions.sql                                                             | [scenario 20](../SCENARIO_EVIDENCE.md)    |            |
| LCM-24 | An exchange difference has its own entry and leaves the landed cost as it is                                        | VERIFIED PASS | 0.2    | 76_exchange_entries.sql                                                                    | [scenario 31](../SCENARIO_EVIDENCE.md)    |            |
| LCM-25 | Estimate, broker, customs and payment stay side by side for every tax, and every payment has its receipt            | VERIFIED PASS | 0.2    | 89_zzzzz_zzzzzzzzzzzzzzz_finance.sql; browser test "customs finance, disputes and reports" |                                           |            |

## Workflow and automation (10 %)

| Id     | Acceptance criterion                                                       | Status        | Points | Evidence                                                                                                                                                                                                                      | Acceptance tests                       | Still open |
| ------ | -------------------------------------------------------------------------- | ------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ---------- |
| LCM-5  | A new charge divides itself                                                | VERIFIED PASS | 0.3    | 32_landed.sql "save a cost", "the actual cost takes the place of the estimate"; browser test "landed cost"                                                                                                                    |                                        |            |
| LCM-10 | Prices come from the contracts for freight, clearance and storage          | VERIFIED PASS | 0.3    | 39_landed_ways.sql: prices of a contract per consignment, container, TEU, kg, cubic metre, percent and container day; container days become a cost that corrects itself when a container is saved; browser test "landed cost" |                                        |            |
| LCM-16 | Finance is told, and counts as informed only by its own person or a letter | VERIFIED PASS | 0.3    | 52_landed_adjustments.sql                                                                                                                                                                                                     | [86](../TEST_EVIDENCE.md)              |            |
| LCM-20 | The assessment of customs prepares the adjustment by itself, once          | VERIFIED PASS | 0.3    | 55_exposures.sql                                                                                                                                                                                                              | [scenario 12](../SCENARIO_EVIDENCE.md) |            |

## Frontend and user experience (5 %)

| Id     | Acceptance criterion                                                        | Status                         | Points | Evidence                                                                                                                                                                                      | Acceptance tests | Still open                                                           |
| ------ | --------------------------------------------------------------------------- | ------------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | -------------------------------------------------------------------- |
| LCM-17 | Works in the browser                                                        | VERIFIED PASS                  | 0.3    | Opened in the browser in the dark and the light theme, by keyboard, against the automatic WCAG rules, and on a phone: tests/screens/screens.spec.ts "landed cost", "a landed cost adjustment" |                  |                                                                      |
| LCM-18 | A person of an organization has worked with the pages of the programme V6.0 | EXTERNAL VERIFICATION REQUIRED | 0.0    | Tested with invented data only, in the browser tests                                                                                                                                          |                  | The owner or a manager goes through the pages and says what is wrong |

## Reporting and reconciliation (5 %)

| Id     | Acceptance criterion                                                                       | Status        | Points | Evidence                                                                                                           | Acceptance tests          | Still open |
| ------ | ------------------------------------------------------------------------------------------ | ------------- | ------ | ------------------------------------------------------------------------------------------------------------------ | ------------------------- | ---------- |
| LCM-6  | Landed cost per unit with its parts                                                        | VERIFIED PASS | 0.2    | Page LANDED COST with a CSV file; browser test "landed cost"                                                       |                           |            |
| LCM-11 | Landed cost by supplier, origin, destination, Incoterm, kg, cubic metre, container and TEU | VERIFIED PASS | 0.2    | public.fn_lcm_report, tab REPORTS with print and file; tests/unit/landedReport.test.ts; browser test "landed cost" |                           |            |
| LCM-19 | Before and after for each import line                                                      | VERIFIED PASS | 0.2    | 52_landed_adjustments.sql; tests/unit/adjustmentsPage.test.ts                                                      | [83](../TEST_EVIDENCE.md) |            |

## Testing and verification (10 %)

| Id    | Acceptance criterion | Status        | Points | Evidence                                                             | Acceptance tests | Still open |
| ----- | -------------------- | ------------- | ------ | -------------------------------------------------------------------- | ---------------- | ---------- |
| LCM-7 | Scenario 7           | VERIFIED PASS | 1.0    | 32_landed.sql; browser test "landed cost"; tests/unit/landed.test.ts |                  |            |
