# Engineering programme

The programme that brings ByKonsol to a measured engineering quality of 10 out of 10. Start with
[ENGINEERING_PROGRESS.md](ENGINEERING_PROGRESS.md): it says where the work stands and what comes next.

| Document                                              | Holds                                                                      | State           |
| ----------------------------------------------------- | -------------------------------------------------------------------------- | --------------- |
| [ENGINEERING_PROGRESS.md](ENGINEERING_PROGRESS.md)    | Last and next task, open pull requests, blockers, latest score             | Current         |
| [ENGINEERING_SCORECARD.md](ENGINEERING_SCORECARD.md)  | The score, made from [criteria.json](criteria.json)                        | Current         |
| [ENGINEERING_BASELINE.md](ENGINEERING_BASELINE.md)    | What was measured at the start                                             | Fixed           |
| [ENGINEERING_ROADMAP.md](ENGINEERING_ROADMAP.md)      | Tasks in order of priority                                                 | Current         |
| [TECHNICAL_DEBT.md](TECHNICAL_DEBT.md)                | The remediation register                                                   | Current         |
| [ARCHITECTURE.md](../ARCHITECTURE.md)                 | Views, layers, dependency rules                                            | Exists          |
| [DATABASE_DICTIONARY](../data/dictionary.md)          | Tables and columns                                                         | Exists          |
| [CHANGELOG.md](../../CHANGELOG.md)                    | Changes per release                                                        | Exists          |
| DEPLOYMENT_RUNBOOK                                    | [Deploy lanes](../deploy-lanes.md); rollback steps are still to be written | Partly          |
| [BUSINESS_RULES.md](BUSINESS_RULES.md)                | Who may do what, and what happens the second time                          | Current         |
| API_CATALOGUE, ROLE_PERMISSION_MATRIX                 | Routes and rights, made from the source                                    | To do (ENG-017) |
| TESTING_STRATEGY, TEST_COVERAGE, PERFORMANCE_BASELINE | How and what we test and measure                                           | To do (ENG-017) |
| DISASTER_RECOVERY                                     | Public part of the recovery plan                                           | To do (ENG-016) |

Security findings, recovery details and everything about clients are kept in a private place, never in this public repository.

## How the score is made

1. A result is measured with the method named in `criteria.json`.
2. The result, its status, the date and the commit are changed in `criteria.json`.
3. `npm run scorecard` makes the scorecard again. CI fails when the two differ.

The screen ENGINEERING HEALTH (`/admin/engineering-health`, Portal Super Admin only) shows the score with the measures of the
running service. It reads three sources: `public.fn_engineering_health` (counted in the database, kept every night),
`criteria.json` with `scripts/structure-baseline.json` (read when the app is built), and [measurements.json](measurements.json)
for results of a test or tool run: add a line there after each new measurement. What has no source shows NOT MEASURED.

`pass` needs a measured result that reaches the threshold. A document, a script or a plan alone earns nothing.
