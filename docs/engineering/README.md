# Engineering programme

The programme that brings ByKonsol to a measured engineering quality of 10 out of 10. Start with
[ENGINEERING_PROGRESS.md](ENGINEERING_PROGRESS.md): it says where the work stands and what comes next.

| Document                                                       | Holds                                                                                     | State                                      |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------ |
| [ENGINEERING_PROGRESS.md](ENGINEERING_PROGRESS.md)             | Last and next task, open pull requests, blockers, latest score                            | Current                                    |
| [ENGINEERING_SCORECARD.md](ENGINEERING_SCORECARD.md)           | The score, made from [criteria.json](criteria.json)                                       | Current                                    |
| [ENGINEERING_BASELINE.md](ENGINEERING_BASELINE.md)             | What was measured at the start                                                            | Fixed                                      |
| [ENGINEERING_ROADMAP.md](ENGINEERING_ROADMAP.md)               | Tasks in order of priority                                                                | Current                                    |
| [TECHNICAL_DEBT.md](TECHNICAL_DEBT.md)                         | The remediation register                                                                  | Current                                    |
| [ARCHITECTURE.md](../ARCHITECTURE.md)                          | Views, layers, dependency rules                                                           | Exists                                     |
| [DATABASE_DICTIONARY](../data/dictionary.md)                   | Tables and columns                                                                        | Exists                                     |
| [CHANGELOG.md](../../CHANGELOG.md)                             | Changes per release                                                                       | Exists                                     |
| [DEPLOYMENT_RUNBOOK.md](DEPLOYMENT_RUNBOOK.md)                 | Going live and going back, with [deploy lanes](../deploy-lanes.md)                        | Current                                    |
| [FUNCTIONAL_SCORECARD.md](FUNCTIONAL_SCORECARD.md)             | Score per phase of the compliance programme, made from [functional.json](functional.json) | Current                                    |
| [MODULE_SCORECARD.md](MODULE_SCORECARD.md)                     | Score of the eight compliance modules, with a page per module                             | Current                                    |
| [MASTER_AUDIT.md](MASTER_AUDIT.md)                             | What the compliance modules had, defects, missing tables                                  | 23 December 2026                           |
| [CUSTOMS_COMPLIANCE_ENGINE.md](CUSTOMS_COMPLIANCE_ENGINE.md)   | Diagrams, calculations, amounts that stay apart, traceability, regimes that go together   | Current                                    |
| [REGULATORY_SOURCE_REGISTER.md](REGULATORY_SOURCE_REGISTER.md) | Legal sources and what they are used for                                                  | None confirmed                             |
| [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)                   | What the compliance modules cannot do yet                                                 | Current                                    |
| [BUSINESS_RULES.md](BUSINESS_RULES.md)                         | Who may do what, and what happens the second time                                         | Current                                    |
| [API_CATALOGUE.md](API_CATALOGUE.md)                           | Every server route: who, what goes in, what a visitor gets. Made from the source          | Current                                    |
| [ROLE_PERMISSION_MATRIX.md](ROLE_PERMISSION_MATRIX.md)         | Who may do what, as tested. Made from the tests                                           | Current                                    |
| [TESTING_STRATEGY.md](TESTING_STRATEGY.md)                     | Which test catches which mistake, and the rules                                           | Current                                    |
| [PERFORMANCE_BASELINE.md](PERFORMANCE_BASELINE.md)             | Load test, weight of the pages, slow points                                               | Current                                    |
| [TEST_COVERAGE.md](TEST_COVERAGE.md)                           | Which code is reached by which tests                                                      | Current, `npm run test:reach`              |
| [DISASTER_RECOVERY.md](DISASTER_RECOVERY.md)                   | Public part of the recovery plan                                                          | Current; steps by hand not timed (ENG-016) |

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
