<!-- Made by `npm run scorecard` from functional.json, acceptance.json and scenarios.json. Do not edit by hand. -->

# IDA: Industrial development

The licence, the registered capacity, the need for imported materials and parts, the approvals of the authority, and the local content of a product.

**9.0 of 10**, target 10. Measured 2026-12-26 on release 42 (migration 20261226241000). Self-assessed: this is not a certification. A verified pass gives all points, a partial implementation half, a verified fail and what needs an external verification none. Every criterion counts, passed or open, at its published weight.

Before (programme V7.1) and now, by the formula until V7.1: 8.6 → **8.6**

What the programmes V7.0 to V7.2 corrected:

- Imports without an import approval are listed on the control tower (release 32)
- What was used is never taken for an approval: shared orders need approved shares (release 37)
- A work role for the people of the industrial approvals (release 39)
- Kinds of goods need a rule before they go on a shipment (release 42)

- Tables: `cst.ida_licence`, `cst.ida_product`, `cst.ida_capacity`, `cst.ida_need`, `cst.ida_need_line`, `cst.ida_take`, `cst.ida_take_move`, `cst.ida_content`, `cst.ida_content_line`, `cst.ida_event`
- Code: `src/features/development/`, `supabase/migrations/20261225113000_industrial_development_authority.sql`

## Database integrity and relationships (15 %)

| Id    | Acceptance criterion                                                                                                   | Status        | Points | Evidence                      | Acceptance tests | Still open |
| ----- | ---------------------------------------------------------------------------------------------------------------------- | ------------- | ------ | ----------------------------- | ---------------- | ---------- |
| IDA-1 | Licence, register, products, capacity, need, submission, approval and use are records of their own with their document | VERIFIED PASS | 1.5    | 49_industrial_development.sql |                  |            |

## Classification and logic (15 %)

| Id     | Acceptance criterion                                                                                     | Status        | Points | Evidence                                         | Acceptance tests                      | Still open |
| ------ | -------------------------------------------------------------------------------------------------------- | ------------- | ------ | ------------------------------------------------ | ------------------------------------- | ---------- |
| IDA-2  | Need, submission and approval keep their own quantities, and an acknowledgement is no approval           | VERIFIED PASS | 0.4    | 49_industrial_development.sql                    |                                       |            |
| IDA-3  | An approval is used once from the order to customs, and never twice for one import                       | VERIFIED PASS | 0.4    | 49_industrial_development.sql; 54_acceptance.sql | [21, 22, 23](../TEST_EVIDENCE.md)     |            |
| IDA-4  | Goods made abroad and bought here are not local                                                          | VERIFIED PASS | 0.4    | 49_industrial_development.sql                    | [34](../TEST_EVIDENCE.md)             |            |
| IDA-15 | An import approval says nothing about the figures of the other authority; an import without one is named | VERIFIED PASS | 0.4    | 60_whole_ways.sql                                | [scenario 8](../SCENARIO_EVIDENCE.md) |            |

## Calculation accuracy (15 %)

| Id     | Acceptance criterion                                                                     | Status        | Points | Evidence                                         | Acceptance tests                       | Still open |
| ------ | ---------------------------------------------------------------------------------------- | ------------- | ------ | ------------------------------------------------ | -------------------------------------- | ---------- |
| IDA-5  | Capacity in use, material need through all levels, and what is free of an approval       | VERIFIED PASS | 0.5    | 49_industrial_development.sql; 54_acceptance.sql | [19, 20, 21](../TEST_EVIDENCE.md)      |            |
| IDA-6  | Local content in three ways; worked out, declared and certified stay apart               | VERIFIED PASS | 0.5    | 49_industrial_development.sql; 54_acceptance.sql | [33, 35](../TEST_EVIDENCE.md)          |            |
| IDA-16 | Without an approved share an order made from several imports gives no final approval use | VERIFIED PASS | 0.5    | 68_shared_orders.sql                             | [scenario 19](../SCENARIO_EVIDENCE.md) |            |

## Regulatory compliance (15 %)

| Id     | Acceptance criterion                                                                               | Status                | Points | Evidence                                                                                                                      | Acceptance tests                       | Still open                                                                                 |
| ------ | -------------------------------------------------------------------------------------------------- | --------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------ |
| IDA-7  | Licence and industrial register have a source                                                      | PARTIALLY IMPLEMENTED | 0.3    | Law 15 of 2017, in a summary by a law firm without article numbers                                                            |                                        | Read the law and its executive regulation, and confirm them                                |
| IDA-8  | Approvals for imported materials and parts, and the way local content is worked out, have a source | VERIFIED FAIL         | 0.0    | No official text was found; the three ways to work out local content are described, none is named as the one of the authority |                                        | The rules of the Industrial Development Authority on import approvals and on local content |
| IDA-17 | A kind of goods that no rule opened is held                                                        | VERIFIED PASS         | 0.5    | 75_equipment.sql                                                                                                              | [scenario 29](../SCENARIO_EVIDENCE.md) |                                                                                            |

## Financial integrity (10 %)

| Id    | Acceptance criterion                                 | Status        | Points | Evidence                                                           | Acceptance tests | Still open |
| ----- | ---------------------------------------------------- | ------------- | ------ | ------------------------------------------------------------------ | ---------------- | ---------- |
| IDA-9 | Value and quantity of an approval both limit its use | VERIFIED PASS | 1.0    | 49_industrial_development.sql "more value than the approval holds" |                  |            |

## Workflow and automation (10 %)

| Id     | Acceptance criterion                                                         | Status        | Points | Evidence                      | Acceptance tests | Still open |
| ------ | ---------------------------------------------------------------------------- | ------------- | ------ | ----------------------------- | ---------------- | ---------- |
| IDA-10 | A second person approves, the document is needed, and the last days are told | VERIFIED PASS | 1.0    | 49_industrial_development.sql |                  |            |

## Frontend and user experience (5 %)

| Id     | Acceptance criterion                                                        | Status                         | Points | Evidence                                                                                                                                                                     | Acceptance tests | Still open                                                           |
| ------ | --------------------------------------------------------------------------- | ------------------------------ | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | -------------------------------------------------------------------- |
| IDA-11 | Works in the browser                                                        | VERIFIED PASS                  | 0.3    | Opened in the browser in the dark and the light theme, by keyboard, against the automatic WCAG rules, and on a phone: tests/screens/screens.spec.ts "industrial development" |                  |                                                                      |
| IDA-12 | A person of an organization has worked with the pages of the programme V6.0 | EXTERNAL VERIFICATION REQUIRED | 0.0    | Tested with invented data only, in the browser tests                                                                                                                         |                  | The owner or a manager goes through the pages and says what is wrong |

## Reporting and reconciliation (5 %)

| Id     | Acceptance criterion                                         | Status        | Points | Evidence                                                                             | Acceptance tests | Still open |
| ------ | ------------------------------------------------------------ | ------------- | ------ | ------------------------------------------------------------------------------------ | ---------------- | ---------- |
| IDA-13 | What is free, reserved, on its way and used of each approval | VERIFIED PASS | 0.5    | 49_industrial_development.sql "1,000 less 250 used less 150 on their way leaves 600" |                  |            |

## Testing and verification (10 %)

| Id     | Acceptance criterion                                                                     | Status        | Points | Evidence                                                                 | Acceptance tests | Still open |
| ------ | ---------------------------------------------------------------------------------------- | ------------- | ------ | ------------------------------------------------------------------------ | ---------------- | ---------- |
| IDA-14 | Rights, wrong input, repeats, cuts and two people at once are tested for every operation | VERIFIED PASS | 1.0    | tests/db/process/matrix.txt and coverage.txt; test:tenant and test:roles |                  |            |
