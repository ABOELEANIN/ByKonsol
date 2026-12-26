<!-- Made by `npm run scorecard` from functional.json, acceptance.json and scenarios.json. Do not edit by hand. -->

# Functional scorecard

**TARGET NOT YET ACHIEVED**: the target is 100 of 100 for engineering and for the functions, and 10 of 10 for every module.

Measured 2026-12-25 on release 34 (migration 20261226013000). Self-assessed: this is not a certification.

- **Overall: 7.9 of 10**, engineering and functions together divided by 20
- **Functions: 74.8 of 100**
- **Engineering, by the weights of the programme V7.0: 82.8 of 100**. The same criteria by the weights of the
  engineering programme are in [ENGINEERING_SCORECARD.md](ENGINEERING_SCORECARD.md)
- **Modules: 9.3 of 10 on average**, see [MODULE_SCORECARD.md](MODULE_SCORECARD.md)
- The 100 acceptance tests: [TEST_EVIDENCE.md](TEST_EVIDENCE.md); the 22 scenarios: [SCENARIO_EVIDENCE.md](SCENARIO_EVIDENCE.md)

|                        | Before: 25 December 2026, programme V6.0 (release 27) | Now  |
| ---------------------- | ----------------------------------------------------- | ---- |
| Engineering            | 82.8                                                  | 82.8 |
| Functions              | 74.8                                                  | 74.8 |
| Modules, average of 10 | 9.4                                                   | 9.3  |

A verified pass gives all points, a partial implementation half, a verified fail and what needs an external verification none. A criterion added by the programme V7.0 can lower a score, never raise it.

## What a release has to pass

The average says nothing about these: one that is open keeps the app from being called ready for official use.

| Must not exist                                               | State    | Evidence                                                                                                                    |
| ------------------------------------------------------------ | -------- | --------------------------------------------------------------------------------------------------------------------------- |
| A critical financial calculation defect                      | PASSED   | None known: all acceptance tests, the 15 scenarios and the random-number tests pass on this commit                          |
| Unauthorized cross-tenant access                             | PASSED   | Every table and function asked by every kind of person: `npm run test:tenant`                                               |
| Duplicate settlement or recovery exposure                    | PASSED   | 55_exposures.sql, 59_random_years.sql and concurrent.sh                                                                     |
| Disabled mandatory regulatory validation                     | PASSED   | Ports, regimes and approvals are refused in the database, not only on the page                                              |
| Incomplete fiscal-year exposure reconciliation               | PASSED   | Scenarios 3 and 4                                                                                                           |
| Unresolved critical database integrity errors                | PASSED   | All links are checked at the rebuild and at the restore drill                                                               |
| Failed mandatory acceptance scenarios                        | PASSED   | [SCENARIO_EVIDENCE.md](SCENARIO_EVIDENCE.md)                                                                                |
| Unverified mandatory legal rules used in official processing | **OPEN** | 12 of 29 sources are not confirmed by a person; the monthly charge was not compared with the Official Gazette               |
| Missing required operational or accounting approval          | **OPEN** | No accountant, customs broker or factory has confirmed the work                                                             |
| Unverified recovery capability                               | **OPEN** | The restore is proven and timed; the minutes that would be lost are measured, and making a new project by hand is not timed |

## Functions

| Area                                    | Weight | Points |
| --------------------------------------- | ------ | ------ |
| Master data and location management     | 8      | 6.7    |
| Purchasing and shipping                 | 10     | 6.7    |
| Shipment lifecycle                      | 8      | 5.3    |
| Customs regimes and compliance          | 15     | 13.1   |
| Industrial compliance and manufacturing | 15     | 9.4    |
| Trade qualification                     | 8      | 6.0    |
| Financial recovery                      | 7      | 4.7    |
| Landed cost and financial integrity     | 10     | 6.7    |
| Annual customs settlement               | 5      | 3.8    |
| Contracts and tariffs                   | 4      | 4.0    |
| Workflow and automation                 | 4      | 4.0    |
| Reporting and reconciliation            | 3      | 3.0    |
| User experience and integration         | 3      | 1.5    |

### Master data and location management

| Id    | Acceptance criterion                                                                     | Status                | Points | Evidence                                                         | Acceptance tests       | Still open                        |
| ----- | ---------------------------------------------------------------------------------------- | --------------------- | ------ | ---------------------------------------------------------------- | ---------------------- | --------------------------------- |
| F-1.1 | One list of organizations, goods, units, currencies, HS codes and places for all modules | VERIFIED PASS         | 2.7    | tests/db/process/13_b_master_columns.sql, 47_places.sql          |                        |                                   |
| F-1.2 | A place offers only the parts it can play: filing, loading, discharge                    | VERIFIED PASS         | 2.7    | 47_places.sql                                                    | [95](TEST_EVIDENCE.md) |                                   |
| F-1.3 | Customs offices of Egypt are complete                                                    | PARTIALLY IMPLEMENTED | 1.3    | 39 offices with their sources; what no source confirms is marked |                        | The list of the Customs Authority |

### Purchasing and shipping

| Id    | Acceptance criterion                                                                                                                      | Status                         | Points | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Acceptance tests                    | Still open                                                                                                                         |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| F-2.1 | Orders, quotations and invoices are entered, uploaded, approved and linked                                                                | VERIFIED PASS                  | 2.0    | 02_orders.sql; browser tests "orders", "order upload"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |                                     |                                                                                                                                    |
| F-2.2 | A quantity on order, on its way and at customs is counted once                                                                            | VERIFIED PASS                  | 2.0    | 54_acceptance.sql                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | [22, 23](TEST_EVIDENCE.md)          |                                                                                                                                    |
| F-2.3 | Real orders of an organization went through                                                                                               | EXTERNAL VERIFICATION REQUIRED | 0.0    | Only invented data and three demo organizations are in the app                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |                                     | The first organization works with it                                                                                               |
| F-2.4 | An order line is followed from its confirmation over shipment, receipt and shortage to its bill                                           | VERIFIED PASS                  | 2.0    | 56_orders_and_files.sql; 60_whole_ways.sql                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | [scenario 15](SCENARIO_EVIDENCE.md) |                                                                                                                                    |
| F-2.5 | The boundary of the system: inbound starts from an approved material purchase order, outbound from an approved finished goods sales order | VERIFIED PASS                  | 2.0    | A shipment without an approved order is refused, and an order keeps its approval from the ERP: 62_approved_orders.sql; a start signal without one: 62_approved_orders.sql. Nothing is in front of an order any more (release 34, ADR 0019). An organization can take orders from its source only: 45_entry_settings.sql. A new external organization of an order is approved by the Logistics Manager: 02_orders.sql. Until release 33 this criterion asked for purchase requests; the owner put them outside the system on 25 December 2026 |                                     | The approval is entered or read from a file; no ERP confirms it yet (F-2.3 and the connection to an ERP are criteria of their own) |

### Shipment lifecycle

| Id    | Acceptance criterion                                         | Status                         | Points | Evidence                                   | Acceptance tests                    | Still open                           |
| ----- | ------------------------------------------------------------ | ------------------------------ | ------ | ------------------------------------------ | ----------------------------------- | ------------------------------------ |
| F-3.1 | Ports and offices of a shipment with several legs stay apart | VERIFIED PASS                  | 2.0    | 47_places.sql                              | [92, 93, 94, 96](TEST_EVIDENCE.md)  |                                      |
| F-3.2 | Days of containers are counted from the contract             | VERIFIED PASS                  | 2.0    | 32_landed.sql                              | [44](TEST_EVIDENCE.md)              |                                      |
| F-3.3 | Real shipments went through                                  | EXTERNAL VERIFICATION REQUIRED | 0.0    | No real shipment is in the app             |                                     | The first organization works with it |
| F-3.4 | The file of a shipment closes only when nothing is open      | VERIFIED PASS                  | 2.0    | 56_orders_and_files.sql; 60_whole_ways.sql | [scenario 15](SCENARIO_EVIDENCE.md) |                                      |

### Customs regimes and compliance

| Id    | Acceptance criterion                                                                    | Status                | Points | Evidence                              | Acceptance tests                       | Still open                                                |
| ----- | --------------------------------------------------------------------------------------- | --------------------- | ------ | ------------------------------------- | -------------------------------------- | --------------------------------------------------------- |
| F-4.1 | Six regimes, each with its own rules; a change of regime keeps the first                | VERIFIED PASS         | 3.0    | 50_obligations.sql; 54_acceptance.sql | [2, 5, 8, 9, 10, 12](TEST_EVIDENCE.md) |                                                           |
| F-4.2 | An import needs its ports of filing and discharge, an export of filing and loading      | VERIFIED PASS         | 3.0    | 47_places.sql                         | [88, 89, 90, 91, 97](TEST_EVIDENCE.md) |                                                           |
| F-4.3 | Obligations, guarantees and deadlines                                                   | VERIFIED PASS         | 3.0    | 50_obligations.sql; 37_last_days.sql  | [6, 7](TEST_EVIDENCE.md)               |                                                           |
| F-4.4 | Every rule has a source that a person confirmed                                         | PARTIALLY IMPLEMENTED | 1.5    | 17 of the 29 sources are confirmed    |                                        | Twelve sources wait for a person or for an official paper |
| F-4.5 | Each import line bears its own differences; nothing is set off without a confirmed rule | VERIFIED PASS         | 3.0    | 55_exposures.sql; 58_yearly_ways.sql  | [scenario 3](SCENARIO_EVIDENCE.md)     |                                                           |

### Industrial compliance and manufacturing

| Id    | Acceptance criterion                                                   | Status                         | Points | Evidence                                                                            | Acceptance tests                                           | Still open                    |
| ----- | ---------------------------------------------------------------------- | ------------------------------ | ------ | ----------------------------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------- |
| F-5.1 | Capacity, need, approvals and local content                            | VERIFIED PASS                  | 3.0    | 49_industrial_development.sql                                                       | [19, 20, 21, 33, 34, 35](TEST_EVIDENCE.md)                 |                               |
| F-5.2 | Four layers of figures, orders of the factory, mass balance            | VERIFIED PASS                  | 3.0    | 48_industrial_control.sql; 54_acceptance.sql                                        | [24, 25, 27, 28, 29, 30, 53, 54, 57, 60](TEST_EVIDENCE.md) |                               |
| F-5.3 | The rules of both authorities have a source                            | PARTIALLY IMPLEMENTED          | 1.5    | A law and a summary were read, not the rules for import approvals and local content |                                                            | The rules of both authorities |
| F-5.4 | A factory worked with it                                               | EXTERNAL VERIFICATION REQUIRED | 0.0    | Tested with invented data only                                                      |                                                            | A factory tries it            |
| F-5.5 | Both authorities are independent, and what lacks an approval is listed | VERIFIED PASS                  | 3.0    | 60_whole_ways.sql                                                                   | [scenario 8](SCENARIO_EVIDENCE.md)                         |                               |

### Trade qualification

| Id    | Acceptance criterion                                             | Status                | Points | Evidence                                                       | Acceptance tests               | Still open                                                                           |
| ----- | ---------------------------------------------------------------- | --------------------- | ------ | -------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------ |
| F-6.1 | Origin by agreement, version and day; qualified zones by quarter | VERIFIED PASS         | 4.0    | 31_origin.sql; 33_qiz.sql                                      | [36, 40, 41](TEST_EVIDENCE.md) |                                                                                      |
| F-6.2 | All agreements have a confirmed source                           | PARTIALLY IMPLEMENTED | 2.0    | Agadir was not found; the African free trade area is not final |                                | The origin text of Agadir; the final rules and states of the African free trade area |

### Financial recovery

| Id    | Acceptance criterion                                                     | Status        | Points | Evidence                         | Acceptance tests                       | Still open                                  |
| ----- | ------------------------------------------------------------------------ | ------------- | ------ | -------------------------------- | -------------------------------------- | ------------------------------------------- |
| F-7.1 | Duty back for exports and for refused goods, each by its own rules       | VERIFIED PASS | 1.8    | 29_claims.sql; 46_home_use.sql   | [3, 4, 13, 17, 39](TEST_EVIDENCE.md)   |                                             |
| F-7.2 | Support: claimed, approved, received, recognised                         | VERIFIED PASS | 1.8    | 29_claims.sql; 54_acceptance.sql | [37, 38](TEST_EVIDENCE.md)             |                                             |
| F-7.3 | The rates of the support programme come from its decision                | VERIFIED FAIL | 0.0    | Newspapers disagree              |                                        | The decision of the Export Development Fund |
| F-7.4 | Refund, drawback and support each run to the closed claim and stay apart | VERIFIED PASS | 1.8    | 60_whole_ways.sql                | [scenario 1, 10](SCENARIO_EVIDENCE.md) |                                             |

### Landed cost and financial integrity

| Id    | Acceptance criterion                                                               | Status                         | Points | Evidence                                                | Acceptance tests                           | Still open                      |
| ----- | ---------------------------------------------------------------------------------- | ------------------------------ | ------ | ------------------------------------------------------- | ------------------------------------------ | ------------------------------- |
| F-8.1 | Costs are divided to the cent, unknown duty gives no final cost                    | VERIFIED PASS                  | 2.5    | 32_landed.sql; 46_home_use.sql                          | [42, 43, 44, 45, 46, 47](TEST_EVIDENCE.md) |                                 |
| F-8.2 | A settlement changes the cost beside the first one, and Finance decides how        | VERIFIED PASS                  | 2.5    | 52_landed_adjustments.sql                               | [82, 83, 84, 85, 86, 87](TEST_EVIDENCE.md) |                                 |
| F-8.3 | An accountant has confirmed the treatment of the amounts                           | EXTERNAL VERIFICATION REQUIRED | 0.0    | Nothing is preset: Finance of each organization chooses |                                            | An accountant reads the choices |
| F-8.4 | Adjustments prepare themselves and are reconciled with the books that were read in | VERIFIED PASS                  | 2.5    | 55_exposures.sql; 57_guarantees_finance_support.sql     | [scenario 3, 12](SCENARIO_EVIDENCE.md)     |                                 |

### Annual customs settlement

| Id    | Acceptance criterion                                                        | Status                | Points | Evidence                                                                                          | Acceptance tests                                                                                           | Still open                                                       |
| ----- | --------------------------------------------------------------------------- | --------------------- | ------ | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| F-9.1 | Fiscal year, yearly report by import line, settlement, charge and VAT on it | VERIFIED PASS         | 1.7    | 51_yearly_settlements.sql; 54_acceptance.sql                                                      | [55, 56, 58, 62, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81](TEST_EVIDENCE.md) |                                                                  |
| F-9.2 | The charge of 1.5 % is confirmed                                            | PARTIALLY IMPLEMENTED | 0.8    | Customs Law 207 of 2020, articles 1, 15 and 33: the full Arabic text and a full translation agree |                                                                                                            | Compare with the Official Gazette, also from which day it counts |
| F-9.3 | A year closes only when every difference has its settlement or answer       | VERIFIED PASS         | 1.7    | 55_exposures.sql; 58_yearly_ways.sql                                                              | [scenario 3, 4](SCENARIO_EVIDENCE.md)                                                                      |                                                                  |

### Contracts and tariffs

| Id     | Acceptance criterion                                                                         | Status        | Points | Evidence                                                 | Acceptance tests                    | Still open |
| ------ | -------------------------------------------------------------------------------------------- | ------------- | ------ | -------------------------------------------------------- | ----------------------------------- | ---------- |
| F-10.1 | Prices per consignment, container, weight and day become a cost                              | VERIFIED PASS | 1.3    | 39_landed_ways.sql; browser test "free days and storage" | [44](TEST_EVIDENCE.md)              |            |
| F-10.2 | A price that was used is never written over, and bills stand beside the contract             | VERIFIED PASS | 1.3    | 56_orders_and_files.sql                                  | [scenario 15](SCENARIO_EVIDENCE.md) |            |
| F-10.3 | Prices in steps, taxes and agreed service levels of a contract, and a message before it ends | VERIFIED PASS | 1.3    | 61_contracts_and_approvals.sql                           |                                     |            |

### Workflow and automation

| Id     | Acceptance criterion                                                                                 | Status        | Points | Evidence                                                                                       | Acceptance tests | Still open |
| ------ | ---------------------------------------------------------------------------------------------------- | ------------- | ------ | ---------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| F-11.1 | A second person approves every claim, figure, settlement and adjustment                              | VERIFIED PASS | 1.3    | 29_claims.sql; 48_industrial_control.sql; 51_yearly_settlements.sql; 52_landed_adjustments.sql |                  |            |
| F-11.2 | Last days are told before they come, once                                                            | VERIFIED PASS | 1.3    | 37_last_days.sql                                                                               |                  |            |
| F-11.3 | An approval can be handed to somebody else during an absence, and a late one goes to the next person | VERIFIED PASS | 1.3    | 61_contracts_and_approvals.sql; 57_guarantees_finance_support.sql                              |                  |            |

### Reporting and reconciliation

| Id     | Acceptance criterion                                                                 | Status        | Points | Evidence                                                         | Acceptance tests            | Still open |
| ------ | ------------------------------------------------------------------------------------ | ------------- | ------ | ---------------------------------------------------------------- | --------------------------- | ---------- |
| F-12.1 | Control tower, material trace, numbers by place, yearly and before-and-after reports | VERIFIED PASS | 1.0    | 53_trace_and_tower.sql; 47_places.sql; 52_landed_adjustments.sql | [98](TEST_EVIDENCE.md)      |            |
| F-12.2 | No duplicate in stock, duty, claims, settlements, cost or books over all modules     | VERIFIED PASS | 1.0    | 54_acceptance.sql                                                | [52, 100](TEST_EVIDENCE.md) |            |
| F-12.3 | The customs lists can be searched, put in order, saved as a view and downloaded      | VERIFIED PASS | 1.0    | tests/screens/screens.spec.ts "lists"                            |                             |            |

### User experience and integration

| Id     | Acceptance criterion                                                     | Status                         | Points | Evidence                                                                                                                                                                                                       | Acceptance tests | Still open                             |
| ------ | ------------------------------------------------------------------------ | ------------------------------ | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | -------------------------------------- |
| F-13.1 | Every page opens in 12 languages, two themes, by keyboard and on a phone | VERIFIED PASS                  | 1.5    | npm run i18n:check; Opened in the browser in the dark and the light theme, by keyboard, against the automatic WCAG rules, and on a phone: tests/screens/screens.spec.ts                                        |                  |                                        |
| F-13.2 | The books of an organization are connected                               | EXTERNAL VERIFICATION REQUIRED | 0.0    | Finance reads in the entries of its accounting program as a file, and an adjustment counts as checked only when the same entry is there: 57_guarantees_finance_support.sql. No accounting program is connected |                  | The owner names the accounting program |

## Engineering

| Area                              | Weight | Points | Not passed                                                                                                             |
| --------------------------------- | ------ | ------ | ---------------------------------------------------------------------------------------------------------------------- |
| Application architecture          | 10     | 10.0   |                                                                                                                        |
| Code quality and maintainability  | 10     | 10.0   |                                                                                                                        |
| Database engineering              | 15     | 15.0   |                                                                                                                        |
| Security and multi-tenancy        | 15     | 10.3   | SEC-8 No open critical or high item in the private risk register; SEC-9 An independent party has assessed the security |
| Performance and scalability       | 10     | 4.0    | PER-2 Real people get the agreed speed; PER-3 The service holds its load; PER-4 Standard database calls are fast       |
| Automated testing                 | 15     | 13.0   | TST-7 A person has used the main journeys with a screen reader and in Arabic                                           |
| Reliability and disaster recovery | 10     | 5.6    | REL-1 A backup is made every night; REL-3 Little data is lost in a disaster; REL-4 The service is back soon            |
| CI/CD and deployment readiness    | 5      | 5.0    |                                                                                                                        |
| Documentation                     | 5      | 5.0    |                                                                                                                        |
| Monitoring and observability      | 5      | 5.0    |                                                                                                                        |
