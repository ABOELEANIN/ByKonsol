# Engineering programme

The programme that brings ByKonsol to a measured engineering quality of 10 out of 10. Start with
[ENGINEERING_PROGRESS.md](ENGINEERING_PROGRESS.md): it says where the work stands and what comes next.

| Document                                                             | Holds                                                                                              | State                                      |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| [ENGINEERING_PROGRESS.md](ENGINEERING_PROGRESS.md)                   | Last and next task, open pull requests, blockers, latest score                                     | Current                                    |
| [ENGINEERING_SCORECARD.md](ENGINEERING_SCORECARD.md)                 | The score, made from [criteria.json](criteria.json)                                                | Current                                    |
| [ENGINEERING_BASELINE.md](ENGINEERING_BASELINE.md)                   | What was measured at the start                                                                     | Fixed                                      |
| [ENGINEERING_ROADMAP.md](ENGINEERING_ROADMAP.md)                     | Tasks in order of priority                                                                         | Current                                    |
| [TECHNICAL_DEBT.md](TECHNICAL_DEBT.md)                               | The remediation register                                                                           | Current                                    |
| [ARCHITECTURE.md](../ARCHITECTURE.md)                                | Views, layers, dependency rules                                                                    | Exists                                     |
| [DATABASE_DICTIONARY](../data/dictionary.md)                         | Tables and columns                                                                                 | Exists                                     |
| [CHANGELOG.md](../../CHANGELOG.md)                                   | Changes per release                                                                                | Exists                                     |
| [DEPLOYMENT_RUNBOOK.md](DEPLOYMENT_RUNBOOK.md)                       | Going live and going back, with [deploy lanes](../deploy-lanes.md)                                 | Current                                    |
| [FUNCTIONAL_SCORECARD.md](FUNCTIONAL_SCORECARD.md)                   | Score per phase of the compliance programme, made from [functional.json](functional.json)          | Current                                    |
| [MODULE_SCORECARD.md](MODULE_SCORECARD.md)                           | Score of the twelve compliance modules, with a page per module                                     | Current                                    |
| [V7_ASSESSMENT.md](V7_ASSESSMENT.md)                                 | The programme V7.0: before and now, and where each of its 33 deliverables is                       | Release 35, kept                           |
| [V7_TRACEABILITY.md](V7_TRACEABILITY.md)                             | Every section of the programme V7.0 with its place, its tests and what is not there                | Release 35, kept                           |
| [V7_1_ASSESSMENT.md](V7_1_ASSESSMENT.md)                             | The programme V7.1: scores, before and now, and where each of its 33 deliverables is               | Release 40, kept                           |
| [V7_1_TRACEABILITY.md](V7_1_TRACEABILITY.md)                         | Every section of the programme V7.1 with its place, its tests and what is not there                | Release 40, kept                           |
| [V7_2_ASSESSMENT.md](V7_2_ASSESSMENT.md)                             | The programme V7.2: scores, before and now, and where each of its 36 deliverables is               | Current                                    |
| [V7_2_TRACEABILITY.md](V7_2_TRACEABILITY.md)                         | Every correction and section of the programme V7.2 with its place, its tests and what is not there | Current                                    |
| [UAT_PLAN.md](UAT_PLAN.md)                                           | How users accept the app with their own records and figures                                        | Prepared, not carried out                  |
| [APPROVAL_MATRIX.md](APPROVAL_MATRIX.md)                             | Who prepares and who approves, by kind of record and by work role                                  | Current                                    |
| [EXTERNAL_APPROVALS.md](EXTERNAL_APPROVALS.md)                       | What only people outside can give                                                                  | Open                                       |
| [SCENARIO_EVIDENCE.md](SCENARIO_EVIDENCE.md)                         | The 33 scenarios, step by step, with the check of each                                             | Current                                    |
| [MASTER_AUDIT.md](MASTER_AUDIT.md)                                   | What the compliance modules had, defects, missing tables                                           | 23 December 2026                           |
| [CUSTOMS_COMPLIANCE_ENGINE.md](CUSTOMS_COMPLIANCE_ENGINE.md)         | Diagrams, calculations, amounts that stay apart, traceability, regimes that go together            | Current                                    |
| [REGULATORY_SOURCE_REGISTER.md](REGULATORY_SOURCE_REGISTER.md)       | Legal sources and what they are used for                                                           | 17 of 30 confirmed                         |
| [PURCHASING_SHIPPING_CONTRACTS.md](PURCHASING_SHIPPING_CONTRACTS.md) | Order quantities, contract prices, bills of providers, the file of a shipment                      | Current                                    |
| [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)                         | What the compliance modules cannot do yet                                                          | Current                                    |
| [BUSINESS_RULES.md](BUSINESS_RULES.md)                               | Who may do what, and what happens the second time                                                  | Current                                    |
| [API_CATALOGUE.md](API_CATALOGUE.md)                                 | Every server route: who, what goes in, what a visitor gets. Made from the source                   | Current                                    |
| [ROLE_PERMISSION_MATRIX.md](ROLE_PERMISSION_MATRIX.md)               | Who may do what, as tested. Made from the tests                                                    | Current                                    |
| [TESTING_STRATEGY.md](TESTING_STRATEGY.md)                           | Which test catches which mistake, and the rules                                                    | Current                                    |
| [PERFORMANCE_BASELINE.md](PERFORMANCE_BASELINE.md)                   | Load test, weight of the pages, slow points                                                        | Current                                    |
| [TEST_COVERAGE.md](TEST_COVERAGE.md)                                 | Which code is reached by which tests                                                               | Current, `npm run test:reach`              |
| [DISASTER_RECOVERY.md](DISASTER_RECOVERY.md)                         | Public part of the recovery plan                                                                   | Current; steps by hand not timed (ENG-016) |

## The customs programme, page by page

| Page                                                                    | Holds                                                                                |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| [BUSINESS_ARCHITECTURE](BUSINESS_ARCHITECTURE.md)                       | Parts of the business, the twelve modules, who decides                               |
| [DATABASE_SCHEMA](DATABASE_SCHEMA.md)                                   | Tables of the customs modules, made from the database                                |
| [DATABASE_RELATIONSHIPS](DATABASE_RELATIONSHIPS.md)                     | How they hang together, made from the database                                       |
| [DATABASE_GAP_ANALYSIS](DATABASE_GAP_ANALYSIS.md)                       | What was missing, what is                                                            |
| [PORT_AND_CUSTOMS_LOCATIONS](PORT_AND_CUSTOMS_LOCATIONS.md)             | Places and what each can do                                                          |
| [POF_POL_POD_VALIDATION](POF_POL_POD_VALIDATION.md)                     | Filing, loading and discharge                                                        |
| [REGULATORY_RULES](REGULATORY_RULES.md)                                 | Which rule stands on which law, confirmed or open                                    |
| [REGULATORY_REVIEW_PACKS](REGULATORY_REVIEW_PACKS.md)                   | One pack for each of the 30 sources: text, use in the app, questions, fields to sign |
| [ACCESS_AND_ADDRESS](ACCESS_AND_ADDRESS.md)                             | Address, sign-in, links and what was seen live (scenario 22)                         |
| [CUSTOMS_FILE](CUSTOMS_FILE.md)                                         | The customs file: routes, purposes, checklist, sources, what is not built, way back  |
| [CUSTOMS_REGIME_ENGINE](CUSTOMS_REGIME_ENGINE.md)                       | The regimes, with a diagram of each                                                  |
| [CUSTOMS_OBLIGATION_LEDGER](CUSTOMS_OBLIGATION_LEDGER.md)               | What is owed, by kind of charge                                                      |
| [CUSTOMS_GUARANTEES](CUSTOMS_GUARANTEES.md)                             | Guarantees                                                                           |
| [CUSTOMS_CUSTODY](CUSTOMS_CUSTODY.md)                                   | Goods in custody                                                                     |
| [CUSTOMS_REGIME_TRANSITIONS](CUSTOMS_REGIME_TRANSITIONS.md)             | Release for the local market                                                         |
| [CROSS_MODULE_COMPATIBILITY](CROSS_MODULE_COMPATIBILITY.md)             | Which modules may use the same goods                                                 |
| [FNL_EXCEPTIONAL_REFUNDS](FNL_EXCEPTIONAL_REFUNDS.md)                   | Duty back for refused goods                                                          |
| [MATERIAL_GENEALOGY](MATERIAL_GENEALOGY.md)                             | Where material came from and went                                                    |
| [BOM_ARCHITECTURE](BOM_ARCHITECTURE.md)                                 | Bills of material and their uses                                                     |
| [INDUSTRIAL_COMPLIANCE](INDUSTRIAL_COMPLIANCE.md)                       | Both industrial authorities                                                          |
| [IMPORT_REQUIREMENTS](IMPORT_REQUIREMENTS.md)                           | Needs, approvals and their use                                                       |
| [LOCAL_CONTENT_ENGINE](LOCAL_CONTENT_ENGINE.md)                         | Local content                                                                        |
| [ICA_SUBMISSION_MANAGEMENT](ICA_SUBMISSION_MANAGEMENT.md)               | Figures that were sent                                                               |
| [ICA_ACCEPTANCE_MANAGEMENT](ICA_ACCEPTANCE_MANAGEMENT.md)               | Figures that were accepted                                                           |
| [ICA_DISAGREEMENT_MANAGEMENT](ICA_DISAGREEMENT_MANAGEMENT.md)           | Differences with the authority                                                       |
| [CONSUMPTION_VARIANCE_ENGINE](CONSUMPTION_VARIANCE_ENGINE.md)           | Real use against own and accepted figures                                            |
| [YIELD_VARIANCE_ENGINE](YIELD_VARIANCE_ENGINE.md)                       | Yield                                                                                |
| [LOSS_VARIANCE_ENGINE](LOSS_VARIANCE_ENGINE.md)                         | Loss by kind                                                                         |
| [MANUFACTURING_MASS_BALANCE](MANUFACTURING_MASS_BALANCE.md)             | Mass balance                                                                         |
| [ANNUAL_CUSTOMS_RECONCILIATION](ANNUAL_CUSTOMS_RECONCILIATION.md)       | The yearly reconciliation                                                            |
| [CUSTOMS_DEVIATION_REPORT](CUSTOMS_DEVIATION_REPORT.md)                 | Its report                                                                           |
| [FISCAL_YEAR_SETTLEMENT](FISCAL_YEAR_SETTLEMENT.md)                     | Years and settlements                                                                |
| [CUSTOMS_DUTY_DIFFERENCE_ENGINE](CUSTOMS_DUTY_DIFFERENCE_ENGINE.md)     | Duty on what was too much                                                            |
| [ADDITIONAL_MONTHLY_CHARGE_ENGINE](ADDITIONAL_MONTHLY_CHARGE_ENGINE.md) | The monthly charge                                                                   |
| [VAT_ON_ADDITIONAL_CHARGES](VAT_ON_ADDITIONAL_CHARGES.md)               | VAT on it                                                                            |
| [RETROSPECTIVE_LANDED_COST](RETROSPECTIVE_LANDED_COST.md)               | Landed cost after a settlement                                                       |
| [LCM_BEFORE_AFTER_REPORT](LCM_BEFORE_AFTER_REPORT.md)                   | The report for Finance                                                               |
| [FINANCE_ADJUSTMENT_WORKFLOW](FINANCE_ADJUSTMENT_WORKFLOW.md)           | The steps of Finance                                                                 |
| [FINANCIAL_CONTROL_MATRIX](FINANCIAL_CONTROL_MATRIX.md)                 | Risks of money and their controls                                                    |
| [CALCULATION_METHODS](CALCULATION_METHODS.md)                           | Every formula with its test                                                          |
| [WORKFLOW_DEFINITIONS](WORKFLOW_DEFINITIONS.md)                         | States, second person, diagrams                                                      |
| [FRONTEND_NAVIGATION](FRONTEND_NAVIGATION.md)                           | Pages and who sees them                                                              |
| [SECURITY_REVIEW](SECURITY_REVIEW.md)                                   | Controls that are checked in public                                                  |
| [PERFORMANCE_REPORT](PERFORMANCE_REPORT.md)                             | What was measured, what not                                                          |
| [PRODUCTION_READINESS](PRODUCTION_READINESS.md)                         | What is ready, what is open                                                          |
| [TEST_EVIDENCE](TEST_EVIDENCE.md)                                       | The 100 acceptance tests and their proofs                                            |

Security findings, recovery details and everything about portal customers are kept in a private place, never in this public repository.

## How the score is made

1. A result is measured with the method named in `criteria.json`.
2. The result, its status, the date and the commit are changed in `criteria.json`.
3. `npm run scorecard` makes the scorecard again. CI fails when the two differ.

The screen ENGINEERING HEALTH (`/admin/engineering-health`, Portal Super Admin only) shows the score with the measures of the
running service. It reads three sources: `public.fn_engineering_health` (counted in the database, kept every night),
`criteria.json` with `scripts/structure-baseline.json` (read when the app is built), and [measurements.json](measurements.json)
for results of a test or tool run: add a line there after each new measurement. What has no source shows NOT MEASURED.

`pass` needs a measured result that reaches the threshold. A document, a script or a plan alone earns nothing.
