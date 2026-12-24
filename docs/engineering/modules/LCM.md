<!-- Made by `npm run scorecard` from functional.json. Do not edit by hand. -->

# LCM: Landed cost

All cost of bringing goods in, divided over the goods.

**6.5 of 10** (before: 1.3). Measured 2026-12-24 on releases 1 to 7 live (guarantees and claims, zones, proof of origin, landed cost, qualified zones, what goes together, programmes and licences); 8 (production in the zones), 9 (messages before a last day) and 10 (reports to print and export) tested, not live, before that at commit `eeaeb7b`. Self-assessed: this is not a certification.

- Tables: `goods_services.landed_charge`, `goods_services.landed_run`, `goods_services.landed_allocation`, `goods_services.charge_type`, `ops.consignment_unit`, `cst.declaration_tax`
- Code: `src/features/landed/`, `supabase/migrations/20261224023000_landed_cost.sql`, `tests/db/process/32_landed.sql`

## Database

| Id    | Requirement                                                             | Status        | Evidence                                                                      | Still open       |
| ----- | ----------------------------------------------------------------------- | ------------- | ----------------------------------------------------------------------------- | ---------------- |
| LCM-1 | Charges, runs and divided amounts are kept                              | VERIFIED PASS | test:tenant 0 problems; a cost is taken back with an opposite line, both stay |                  |
| LCM-9 | Budgeted, quoted, committed and accrued cost beside estimate and actual | FAILED        | Two stages only                                                               | The other stages |

## Logic

| Id    | Requirement                                                                           | Status        | Evidence                                                                                                            | Still open     |
| ----- | ------------------------------------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------- | -------------- |
| LCM-2 | A cost of 100,000 divided 60, 30 and 10 % over the goods                              | VERIFIED PASS | 32_landed.sql "7: freight of 100,000"; the cents of an uneven division go to one lot                                |                |
| LCM-3 | Container days: 100 a day, 5 free days, back on day 8 and 12 makes 1,000              | VERIFIED PASS | 32_landed.sql "7: two containers"; a container that is not back takes no day of another; MY MAP uses the same count |                |
| LCM-8 | Division by container, TEU, order or a mix, and one invoice over several consignments | FAILED        | Seven ways to divide, and a cost of one lot                                                                         | The other ways |

## Regulatory basis

| Id    | Requirement                                                              | Status  | Evidence                                                                                             | Still open                                                  |
| ----- | ------------------------------------------------------------------------ | ------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| LCM-4 | Duty is taken from the declaration and never counted twice with a refund | PARTIAL | 32_landed.sql "7: a duty that came back", "7: suspended duty"; a missing duty leaves the total empty | No accountant has confirmed which costs belong to the goods |

## Automation

| Id     | Requirement                                                       | Status        | Evidence                                                                                                   | Still open                                                                                        |
| ------ | ----------------------------------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| LCM-5  | A new charge divides itself                                       | VERIFIED PASS | 32_landed.sql "save a cost", "the actual cost takes the place of the estimate"; browser test "landed cost" |                                                                                                   |
| LCM-10 | Prices come from the contracts for freight, clearance and storage | PARTIAL       | Free days and prices of demurrage come from the contract of the shipment                                   | Freight, clearance, insurance and storage; the days of the containers become a cost by themselves |

## Reports

| Id     | Requirement                                                                                | Status        | Evidence                                                     | Still open |
| ------ | ------------------------------------------------------------------------------------------ | ------------- | ------------------------------------------------------------ | ---------- |
| LCM-6  | Landed cost per unit with its parts                                                        | VERIFIED PASS | Page LANDED COST with a CSV file; browser test "landed cost" |            |
| LCM-11 | Landed cost by supplier, origin, destination, Incoterm, kg, cubic metre, container and TEU | FAILED        | Not built                                                    | Reports    |

## Tests

| Id    | Requirement | Status        | Evidence                                                             | Still open |
| ----- | ----------- | ------------- | -------------------------------------------------------------------- | ---------- |
| LCM-7 | Scenario 7  | VERIFIED PASS | 32_landed.sql; browser test "landed cost"; tests/unit/landed.test.ts |            |
