# Programme V7.1: assessment

Release 40, 26 December 2026. Self-assessed: this is no certification. **The target of 100 is not reached.** The numbers are made by
`npm run scorecard` and stand in [FUNCTIONAL_SCORECARD.md](FUNCTIONAL_SCORECARD.md); a check in every pull request refuses other ones. What is live on
https://mylogistics.bykonsol.app is written in the [releases](https://github.com/ABOELEANIN/ByKonsol/releases), not here.

## The scores and where they come from

| Assessment                                | Engineering | Functions | Modules | Sources of law confirmed |
| ----------------------------------------- | ----------- | --------- | ------- | ------------------------ |
| Given with the programme V7.1 (`099004d`) | 81          | 81        | 8.2     | 58.6 %                   |
| Own, after V7.0 (releases 34 and 35)      | 82.8        | 74.8      | 9.3     | 17 of 29 (58.6 %)        |
| Own, after V7.1 (release 40)              | 82.8        | 73.4      | 9.3     | 17 of 29 (58.6 %)        |

- **The first row was given to us.** Its criteria are not known, so it can be put beside the own score, not compared with it. The own functions score is
  the lower one, the own score of the modules the higher one. Neither proves the other.
- **Release 34 and release 35 have the same score.** Release 35 brought the boundary of the system: no shipment without an approved order. Its
  criterion F-2.5 came later than the first ones, so passing it could not raise the score.
- **The scenarios 16 and 17** of the revised V7.0 were not in its evidence, which had 15. They are in [SCENARIO_EVIDENCE.md](SCENARIO_EVIDENCE.md) now,
  with 18 to 22 of V7.1. The runs of earlier releases stay as they were, in `release-evidence.json` of each release.
- **Why the functions score went down:** ten criteria came with V7.1. Seven pass. Three wait for people outside: an ERP that sends orders, a professional who
  signs the sources, and a real sign-in with Google at the new address. A new pass never raises a score, an open one lowers it.
- **Why the modules did not move:** what keeps them from 10 are sources of law and a person who works with them, not missing functions.

## Before and now

| Subject                            | Release 35 (`099004d`)                                  | Release 40                                                                                         |
| ---------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Approval of an order               | A date, a name and a number were enough                 | Counts when the ERP sent it or a second person compared it; every version stays (release 36)       |
| Lines on a shipment                | A shipment named an order, not its goods and quantities | Each line checked by itself, purchase and sales alike; what no longer fits is held and listed (36) |
| One factory order, several imports | The app divided the accepted quantity by use            | No result until a person approved the shares (37)                                                  |
| Unconfirmed rule of law            | A typed note was enough to send a settlement            | Not sent without an exception with its reason, records, last day and a second person (38)          |
| First day of the monthly charge    | Could be typed                                          | The registration of the import; another day needs a rule with a confirmed source (38)              |
| Settlement in another currency     | Could not be written in the books                       | Both amounts and an approved rate; books compared account by account (38)                          |
| Who may work in customs            | Managers only                                           | Twelve work roles that see, prepare or approve in their areas (39)                                 |
| Giving back a guarantee            | One person                                              | One asks, another approves (39)                                                                    |
| A source of law                    | Confirmed or not                                        | Eight states, earlier versions, missing papers, a review pack for each of the 29 (39)              |
| A bookmark opened while signed out | Ended on the start page                                 | Opens after the sign-in (39)                                                                       |
| An order in a zone                 | One batch; a delivery in parts took one order for each  | Delivered in parts, the rest stays in work (40)                                                    |
| Days of a container that is out    | Counted when somebody pressed a button                  | Counted every night (40)                                                                           |
| Checks of business processes       | About 4,000                                             | 5,126, and 1,098 cases of 133 operations                                                           |

## Technical assessment

- **Strong:** rules and rights live in the database, where no page can go around them. Every table and function is asked by every kind of person. The
  checks of the business processes run on a new PostgreSQL at each change, and none of them holds a copy of a formula.
- **Weak:** the service was never under load in the cloud. The minutes that can be lost depend on when GitHub starts a job; 15 minutes are not
  guaranteed without a paid extra. Nobody from outside has looked at the security.

## Functional assessment

- **Strong:** the way from an approved order over the import, the factory order, the yearly report and the settlement to the landed cost and the books is
  one chain of links, and the 22 scenarios walk it from start to end.
- **Weak:** no real declaration, factory, ERP or accountant has touched it. 12 of 29 sources of law are open, and none is signed by a professional.
  Capital equipment and tools have no kind of their own in a zone ([KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)).

## Definition of done

**Not met.** Built and tested: every function that can be built without a paper or a person from outside, apart from the rows marked "Partly" in
[V7_1_TRACEABILITY.md](V7_1_TRACEABILITY.md). Open: the approvals of [EXTERNAL_APPROVALS.md](EXTERNAL_APPROVALS.md), a recovery point of 15 minutes, and
100 of 100. This is a handover of the engineering work, not a certificate.

## Going live, and back

One application, one database, no second environment for customers. The order of [DEPLOYMENT_RUNBOOK.md](DEPLOYMENT_RUNBOOK.md) holds, with two points of its own:

1. The migrations run in the order of their names, `20261226070000` to `20261226110000`, after a backup and after they ran on the test database.
2. The app follows at once and never comes first: from release 39 on it asks the database for the work role of a person at every sign-in.
3. Afterwards: the errors of the first minutes, the sign-in, one shipment from an approved order, one page of customs, and `npm run db:drift`.

**Back:** the earlier app is put back in seconds. It works with the new database, because tables and columns were only added. The new rules stay in force
then: an order needs a trusted approval, and an unconfirmed rule an exception, which the earlier app has no page for. When these rules themselves are the
reason to go back, the database is restored from the backup ([DISASTER_RECOVERY.md](DISASTER_RECOVERY.md)), and what was entered since is lost.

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

| #      | Deliverable                                  | Where                                                                                                                                                                |
| ------ | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1      | Source                                       | This repository                                                                                                                                                      |
| 2, 3   | Migrations; safe changes of old data         | `supabase/migrations`, from `20261226070000` to `20261226110000`; they only add. What existed before is carried over in `070000` and `091000`                        |
| 4      | Integrity and reconciliation of the database | [DATABASE_GAP_ANALYSIS.md](DATABASE_GAP_ANALYSIS.md), `npm run db:drift`, [the restore drill](DISASTER_RECOVERY.md#practice)                                         |
| 5      | Relationships of the tables                  | [DATABASE_RELATIONSHIPS.md](DATABASE_RELATIONSHIPS.md)                                                                                                               |
| 6      | What the app runs on                         | [Above](#what-the-app-runs-on)                                                                                                                                       |
| 7      | Relationships of the modules                 | [BUSINESS_ARCHITECTURE.md](BUSINESS_ARCHITECTURE.md)                                                                                                                 |
| 8      | Processes from start to end                  | [WORKFLOW_DEFINITIONS.md](WORKFLOW_DEFINITIONS.md), [PURCHASING_SHIPPING_CONTRACTS.md](PURCHASING_SHIPPING_CONTRACTS.md)                                             |
| 9      | Traceability of material                     | [MATERIAL_GENEALOGY.md](MATERIAL_GENEALOGY.md)                                                                                                                       |
| 10     | Settlement of a year                         | [FISCAL_YEAR_SETTLEMENT.md](FISCAL_YEAR_SETTLEMENT.md)                                                                                                               |
| 11     | From customs to landed cost to Finance       | [RETROSPECTIVE_LANDED_COST.md](RETROSPECTIVE_LANDED_COST.md), [FINANCE_ADJUSTMENT_WORKFLOW.md](FINANCE_ADJUSTMENT_WORKFLOW.md)                                       |
| 12     | Calculations                                 | [CALCULATION_METHODS.md](CALCULATION_METHODS.md)                                                                                                                     |
| 13, 27 | Rules, sources and their state               | [REGULATORY_SOURCE_REGISTER.md](REGULATORY_SOURCE_REGISTER.md), [REGULATORY_RULES.md](REGULATORY_RULES.md), [REGULATORY_REVIEW_PACKS.md](REGULATORY_REVIEW_PACKS.md) |
| 14     | Data dictionary                              | [dictionary.md](../data/dictionary.md)                                                                                                                               |
| 15     | Roles and rights                             | [ROLE_PERMISSION_MATRIX.md](ROLE_PERMISSION_MATRIX.md)                                                                                                               |
| 16     | Approvals and segregation of duties          | [APPROVAL_MATRIX.md](APPROVAL_MATRIX.md)                                                                                                                             |
| 17     | Tests                                        | [TESTING_STRATEGY.md](TESTING_STRATEGY.md)                                                                                                                           |
| 18, 33 | What ran, on which commit and migration      | `release-evidence.json` of the [release](https://github.com/ABOELEANIN/ByKonsol/releases), read from the logs by `scripts/release-evidence.mjs`                      |
| 19     | Speed                                        | [PERFORMANCE_BASELINE.md](PERFORMANCE_BASELINE.md), [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md)                                                                   |
| 20     | Security and organizations                   | [SECURITY_REVIEW.md](SECURITY_REVIEW.md)                                                                                                                             |
| 21     | Recovery                                     | [DISASTER_RECOVERY.md](DISASTER_RECOVERY.md)                                                                                                                         |
| 22     | Going live and back                          | [DEPLOYMENT_RUNBOOK.md](DEPLOYMENT_RUNBOOK.md)                                                                                                                       |
| 23     | Requirements                                 | [V7_1_TRACEABILITY.md](V7_1_TRACEABILITY.md)                                                                                                                         |
| 24     | Engineering score                            | [ENGINEERING_SCORECARD.md](ENGINEERING_SCORECARD.md)                                                                                                                 |
| 25     | Functional score                             | [FUNCTIONAL_SCORECARD.md](FUNCTIONAL_SCORECARD.md)                                                                                                                   |
| 26     | Score of each module                         | [MODULE_SCORECARD.md](MODULE_SCORECARD.md)                                                                                                                           |
| 28     | Ready for work?                              | [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md)                                                                                                                   |
| 29, 32 | Before and now; this assessment              | This page                                                                                                                                                            |
| 30     | What is left, and approvals from outside     | [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md), [EXTERNAL_APPROVALS.md](EXTERNAL_APPROVALS.md)                                                                         |
| 31     | All code in one JSON file                    | Made from the exact commit and given to the owner; not kept here                                                                                                     |
