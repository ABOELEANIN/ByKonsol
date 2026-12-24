<!-- Made by `npm run scorecard` from functional.json. Do not edit by hand. -->

# Functional scorecard

**TARGET NOT YET ACHIEVED**: the target is 100 of 100 for engineering and for the functions, and 10 of 10 for every module.

Measured 2026-12-24 on releases 1 to 7 live (guarantees and claims, zones, proof of origin, landed cost, qualified zones, what goes together, programmes and licences); 8 (production in the zones), 9 (messages before a last day) and 10 (reports to print and export) tested, not live, before that at commit `eeaeb7b`. Self-assessed: this is not a certification.

- **Functions: 52 of 100**
- Engineering: 76.5 of 100, see [ENGINEERING_SCORECARD.md](ENGINEERING_SCORECARD.md)
- Modules: see [MODULE_SCORECARD.md](MODULE_SCORECARD.md)

Pass gives all points, partial gives half, failed and unverified give none.

| Id  | Phase                                            | Weight | Points | Status        | Evidence                                                                                                                                                               | Still open                                                                                                   |
| --- | ------------------------------------------------ | ------ | ------ | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| F-0 | Phase 0, starting point                          | 4      | 4      | VERIFIED PASS | Audit against the live structure; defects listed in MASTER_AUDIT.md                                                                                                    |                                                                                                              |
| F-1 | Phase 1, foundation: rights, separation, sources | 12     | 6      | PARTIAL       | test:roles 392 scenarios and test:tenant without a problem; register of legal sources                                                                                  | No source is confirmed by a person                                                                           |
| F-2 | Phase 2, shared records                          | 10     | 5      | PARTIAL       | Declaration lines keep their id; guarantees and claims are kept once for all modules; periods with counts; certificates of parts; support programmes and zone licences | Documents of a claim                                                                                         |
| F-3 | Phase 3, shared services                         | 18     | 9      | PARTIAL       | Guarantees, claims, approval by a second person, deadlines, exposure per currency, which regimes go together                                                           | Messages before a last day, documents of a claim                                                             |
| F-4 | Phase 4, TAD, DRW, FZN and EZN                   | 18     | 9      | PARTIAL       | Scenarios 1, 2, 5 and 6; periods are counted and closed; licences; production in a zone                                                                                | Taxes beside the duty at a sale from a zone                                                                  |
| F-5 | Phase 5, COO, QIZ and EDF                        | 14     | 7      | PARTIAL       | Scenarios 3, 4 and 8; rates and limits of support programmes                                                                                                           | Confirmed sources of the agreements and the rates                                                            |
| F-6 | Phase 6, landed cost                             | 8      | 4      | PARTIAL       | Scenario 7: 32_landed.sql and the browser test "landed cost"                                                                                                           | Budgeted, quoted and committed cost; division by container and order; reports by supplier, weight and volume |
| F-7 | Phase 7, joined-up view                          | 8      | 4      | PARTIAL       | Overview with money and deadlines per organization; landed cost less the duty that came back; scenario 9; lists to download                                            | Messages, print                                                                                              |
| F-8 | Phase 8, checked as a whole                      | 8      | 4      | PARTIAL       | All ten scenarios with invented data; 336 of 336 cases of the operations matrix                                                                                        | Acceptance by a user                                                                                         |
