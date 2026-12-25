# Programme V7.0: assessment

Release 34, 25 December 2026. Self-assessed: this is no certification. **The target of 100 is not reached.** The numbers are made by
`npm run scorecard` and stand in [FUNCTIONAL_SCORECARD.md](FUNCTIONAL_SCORECARD.md); a check in every pull request refuses other ones.

## The boundary of the system

Inbound starts from an approved purchase order for materials, outbound from an approved sales order for finished goods. What comes before, making,
negotiating and approving an order, belongs to the ERP and is not measured here. What comes after is measured in full: execution, logistics, customs,
compliance, costing and the financial reconciliation. Decision of the owner, 25 December 2026 ([ADR 0019](../adr/0019-starts-from-approved-orders.md)).

The score follows it. The criterion about purchase requests (F-2.5) is replaced by the boundary itself, and since release 35 the boundary is met: no shipment
starts without an approved order. That the ERP really gave the approval is not checked.

## Before and now

| Subject                                  | Release 27 (commit `616cbfd`)                                         | Now                                                                                             |
| ---------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Difference of a year                     | Too much on one import could be set off against too little on another | Belongs to its import line; nothing is set off unless a confirmed rule allows it, and none does |
| Amounts of a settlement                  | Typed by a person                                                     | Taken from the differences                                                                      |
| Closing a year                           | Possible with differences left                                        | Refused until each has its settlement or its approved answer                                    |
| Refund for refused goods                 | Read from the drawback schemes                                        | A rule of its own                                                                               |
| Landed cost after customs                | A person had to start it                                              | Prepared by the app, once; people approve it                                                    |
| Entry in the books                       | A typed number was enough                                             | The entry has to be read in from the accounting program, with the same amount                   |
| Edited purchase order                    | Its lines were made again and lost their invoice                      | The lines stay                                                                                  |
| Price of a contract                      | Written over                                                          | Has days on which it counts; used prices stay                                                   |
| Customs lists                            | No search or download                                                 | 60 lists with search, order, own views and download                                             |
| Imports without approval                 | Not shown                                                             | Tab WITHOUT APPROVAL of the control tower                                                       |
| 1,000 people at once                     | 95 % of the screens within 4.8 s (this computer, same data)           | 0.6 s                                                                                           |
| Cost adjustments with 500 imports a year | Over 40 s                                                             | 1.1 s                                                                                           |
| Restore                                  | The night backup only                                                 | The night backup and what changed since, in 32 seconds, every table compared                    |

## Technical assessment

- **Strong:** rules and rights live in the database, where no page can go around them. Every table and function is asked by every kind of person. Four
  thousand checks of business processes run on a new PostgreSQL at each change, and none of them holds a copy of a formula.
- **Weak:** the service was never under load in the cloud. The minutes that can be lost depend on when GitHub starts a job. Nobody from outside has
  looked at the security.

## Functional assessment

- **Strong:** the whole way from an import over the factory order, the yearly report and the settlement to the landed cost and the books is one chain
  of links, and the 15 scenarios walk it from start to end.
- **Weak:** no real declaration, factory or accountant has touched it. 12 of 29 sources of law are open. A shipment can start without
  an order, and an order does not keep its approval upstream. Roles of a customs or quality manager are not built ([V7_TRACEABILITY.md](V7_TRACEABILITY.md)).

## What the app runs on

```mermaid
flowchart LR
  P[Browser of a person] --> V[Vercel: pages and server routes]
  V --> DB[(Supabase: PostgreSQL 17 with row level security)]
  P --> DB
  V --> ST[Supabase storage: papers]
  DB --> CR[Jobs in the database: last days, Finance, landed cost]
  V --> M[Mail and message services of the organization]
  G[GitHub: source and checks] --> V
  G --> MIG[Migrations by workflow] --> DB
  DB --> B1[Encrypted copy every night]
  DB --> B2[Encrypted copy of what changed]
  B1 --> DR[Restore drill every month]
  B2 --> DR
  ST --> PC[Copy on the computer of the owner]
```

## The 33 deliverables

| #      | Deliverable                                  | Where                                                                                                                                           |
| ------ | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 1      | Source                                       | This repository                                                                                                                                 |
| 2, 3   | Migrations; safe changes of old data         | `supabase/migrations`, from `20261225190000`; what existed before is carried over in `191000`, `193000` and `213000`                            |
| 4      | Integrity and reconciliation of the database | [DATABASE_GAP_ANALYSIS.md](DATABASE_GAP_ANALYSIS.md), `npm run db:drift`, [the restore drill](DISASTER_RECOVERY.md#practice)                    |
| 5      | Relationships of the tables                  | [DATABASE_RELATIONSHIPS.md](DATABASE_RELATIONSHIPS.md)                                                                                          |
| 6      | What the app runs on                         | [Above](#what-the-app-runs-on)                                                                                                                  |
| 7      | Relationships of the modules                 | [BUSINESS_ARCHITECTURE.md](BUSINESS_ARCHITECTURE.md)                                                                                            |
| 8      | Processes from start to end                  | [WORKFLOW_DEFINITIONS.md](WORKFLOW_DEFINITIONS.md), [PURCHASING_SHIPPING_CONTRACTS.md](PURCHASING_SHIPPING_CONTRACTS.md)                        |
| 9      | Traceability of material                     | [MATERIAL_GENEALOGY.md](MATERIAL_GENEALOGY.md)                                                                                                  |
| 10     | Settlement of a year                         | [FISCAL_YEAR_SETTLEMENT.md](FISCAL_YEAR_SETTLEMENT.md)                                                                                          |
| 11     | From customs to landed cost to Finance       | [RETROSPECTIVE_LANDED_COST.md](RETROSPECTIVE_LANDED_COST.md), [FINANCE_ADJUSTMENT_WORKFLOW.md](FINANCE_ADJUSTMENT_WORKFLOW.md)                  |
| 12     | Calculations                                 | [CALCULATION_METHODS.md](CALCULATION_METHODS.md)                                                                                                |
| 13, 27 | Rules, sources and their state               | [REGULATORY_SOURCE_REGISTER.md](REGULATORY_SOURCE_REGISTER.md), [REGULATORY_RULES.md](REGULATORY_RULES.md)                                      |
| 14     | Data dictionary                              | [dictionary.md](../data/dictionary.md)                                                                                                          |
| 15     | Roles and rights                             | [ROLE_PERMISSION_MATRIX.md](ROLE_PERMISSION_MATRIX.md)                                                                                          |
| 16     | Approvals and second person                  | [WORKFLOW_DEFINITIONS.md](WORKFLOW_DEFINITIONS.md), [FINANCIAL_CONTROL_MATRIX.md](FINANCIAL_CONTROL_MATRIX.md)                                  |
| 17     | Tests                                        | [TESTING_STRATEGY.md](TESTING_STRATEGY.md)                                                                                                      |
| 18, 33 | What ran, on which commit and migration      | `release-evidence.json` of the [release](https://github.com/ABOELEANIN/ByKonsol/releases), read from the logs by `scripts/release-evidence.mjs` |
| 19     | Speed                                        | [PERFORMANCE_BASELINE.md](PERFORMANCE_BASELINE.md), [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md)                                              |
| 20     | Security and organizations                   | [SECURITY_REVIEW.md](SECURITY_REVIEW.md)                                                                                                        |
| 21     | Recovery                                     | [DISASTER_RECOVERY.md](DISASTER_RECOVERY.md)                                                                                                    |
| 22     | Going live and back                          | [DEPLOYMENT_RUNBOOK.md](DEPLOYMENT_RUNBOOK.md)                                                                                                  |
| 23     | Requirements                                 | [V7_TRACEABILITY.md](V7_TRACEABILITY.md)                                                                                                        |
| 24     | Engineering score                            | [ENGINEERING_SCORECARD.md](ENGINEERING_SCORECARD.md)                                                                                            |
| 25     | Functional score                             | [FUNCTIONAL_SCORECARD.md](FUNCTIONAL_SCORECARD.md)                                                                                              |
| 26     | Score of each module                         | [MODULE_SCORECARD.md](MODULE_SCORECARD.md)                                                                                                      |
| 28     | Ready for work?                              | [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md)                                                                                              |
| 29, 32 | Before and now; this assessment              | This page                                                                                                                                       |
| 30     | What is left, and approvals from outside     | [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md), [EXTERNAL_APPROVALS.md](EXTERNAL_APPROVALS.md)                                                    |
| 31     | All code in one JSON file                    | Made from the released commit and given to the owner; not kept here                                                                             |
