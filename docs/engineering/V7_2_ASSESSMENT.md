# Programme V7.2: assessment

Release 42, 26 December 2026, from release 40 (`fd24a6a`; work began on `ba149fa`). Self-assessed: this is no certification. **The target of 100 is not
reached.** The numbers are made by `npm run scorecard` and stand in [FUNCTIONAL_SCORECARD.md](FUNCTIONAL_SCORECARD.md); a check in every pull request
refuses other ones. What is live is written in the [releases](https://github.com/ABOELEANIN/ByKonsol/releases), not here.

## The scores and where they come from

| Assessment                                                 | Engineering | Functions | Together, of 10 | Modules | Sources of law confirmed |
| ---------------------------------------------------------- | ----------- | --------- | --------------- | ------- | ------------------------ |
| Given with the programme V7.2, for release 40              | 85          | 87        | 8.6             | 8.6     | 58.6 %                   |
| Own, release 40, formula until V7.1 (made again: the same) | 82.8        | 73.4      | 7.8             | 9.3     | 17 of 30                 |
| Own, release 42, the same formula                          | 82.8        | 73.3      | 7.8             | 9.3     | 17 of 30                 |
| **Own, release 42, every criterion at its weight**         | **82.8**    | **81.3**  | **8.2**         | **9.5** | 17 of 30                 |

- **The first row was given to us.** Its criteria are not known. It stands beside the own score and is no result of a test.
- **By the old formula nothing went up.** It never lets a new pass raise a score, and one new criterion is open: the acceptance by users.
- **The new formula counts every criterion.** 6.4 of the 8 points come from the formula, 1.7 from what releases 41 and 42 brought. No criterion was
  taken away and no weight was changed.
- **Engineering did not move.** What is missing there are an outside look at the security, more than 24 hours of safety without a paid extra, and the
  speed of the service in the cloud.

## Before and now

| Subject                              | Release 40                                    | Release 42                                                                                |
| ------------------------------------ | --------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Quantity on a declaration            | Could be more than the order and the shipment | Each line names its source; never more than what is shipped and approved (41)             |
| Refused goods sent back              | Any lot of the same goods                     | Only the import line they came in with, up to what was refused (41)                       |
| Approval withdrawn after a part left | The whole shipment was held                   | What left stays as it was, the rest is held (41)                                          |
| The public address                   | Sent every page to the app                    | Shows its own page; only links of the app are passed on (41)                              |
| Machinery, tools, samples            | No kind of their own                          | Come in only under an approved rule, counted by the piece (42)                            |
| Exchange differences                 | Shown, not booked                             | Booked under a rule of Finance, once (42)                                                 |
| The yearly report                    | Made at once, for as long as it takes         | In the background, step by step, goes on after a fault (42)                               |
| The 35 reports                       | Each on the page of its module                | In one list, with rights, source and owner (42)                                           |
| Proof of the calculations            | Run by programmers                            | A page where a run is asked for, reviewed by another person and taken along as files (41) |
| Moving up from an older release      | Tried by going live                           | Tried in every pull request, every row compared, and the copy restored (42)               |
| From order to the books              | Walked in the database; its pages one by one  | Also in the browser, by four people on their own screens (42)                             |
| Checks of business processes         | 5,126                                         | About 5,805                                                                               |

## What was seen, what was run, what was told

- **Seen in the source:** the rules named above, each with its place in [V7_2_TRACEABILITY.md](V7_2_TRACEABILITY.md).
- **Run:** all tests of a pull request on the commit itself; the numbers are in `release-evidence.json` of the release. All records were invented.
- **Told by others:** the first row of the scores. The review packs hold what the official pages say as a program read them; that confirms nothing.
- **From outside:** nothing yet. No user, accountant, customs specialist, authority or security company has signed anything.

## What is weak

- The app was used by nobody but the owner, with no real declaration. [UAT_PLAN.md](UAT_PLAN.md) says how that can change.
- 13 of 30 sources of law are open, among them every rate of the support programme.
- With 3,000 imports in one year the page of the fiscal years takes 3 seconds and the rows of a whole year 8 ([numbers](PERFORMANCE_BASELINE.md#customs-pages-of-a-large-factory)).
- Declarations from before release 41 without a certain source stay open until a person decides; nothing was guessed.

## Recommendations

- **Acceptance by users: go ahead**, on the test site, with one organization, anonymous records and figures that its own people worked out before.
- **Official use: not yet.** Three gates are open: unconfirmed rules of law, the approval of Finance and of a customs specialist, and the recovery in
  minutes instead of hours. Until then the app prepares and checks, and people file.

## Definition of done

**Not met.** Built and tested: what can be built without a paper or a person from outside, apart from the rows marked "Partly" in
[V7_2_TRACEABILITY.md](V7_2_TRACEABILITY.md). Open: [EXTERNAL_APPROVALS.md](EXTERNAL_APPROVALS.md). This is a handover of the engineering work, not a certificate.

## Going live, and back

One application, one database. The order of [DEPLOYMENT_RUNBOOK.md](DEPLOYMENT_RUNBOOK.md) holds: backup, migrations in the order of their names, then the app.

**Back:** the earlier app is put back in seconds and works with the new database. The new rules stay in force then: a declaration needs its sources, which the
app before release 41 cannot name. When the rules themselves are the reason to go back, the database is restored from the backup
([DISASTER_RECOVERY.md](DISASTER_RECOVERY.md)), and what was entered since is lost.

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

## The 36 deliverables

| #      | Deliverable                                  | Where                                                                                                                                                                |
| ------ | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1      | Source                                       | This repository                                                                                                                                                      |
| 2, 3   | Migrations; safe changes of old data         | `supabase/migrations`, `20261226130000` to `20261226241000`; what existed before is matched only where the link is certain, in `131000`, and listed otherwise        |
| 4      | Integrity and reconciliation of the database | `npm run test:upgrade`, [DATABASE_GAP_ANALYSIS.md](DATABASE_GAP_ANALYSIS.md), `npm run db:drift`, [the restore drill](DISASTER_RECOVERY.md#practice)                 |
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
| 23     | Requirements                                 | [V7_2_TRACEABILITY.md](V7_2_TRACEABILITY.md)                                                                                                                         |
| 24     | Engineering score                            | [ENGINEERING_SCORECARD.md](ENGINEERING_SCORECARD.md)                                                                                                                 |
| 25     | Functional score                             | [FUNCTIONAL_SCORECARD.md](FUNCTIONAL_SCORECARD.md)                                                                                                                   |
| 26     | Score of each module                         | [MODULE_SCORECARD.md](MODULE_SCORECARD.md)                                                                                                                           |
| 28     | Ready for work?                              | [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md)                                                                                                                   |
| 29, 32 | Before and now; this assessment              | This page                                                                                                                                                            |
| 30     | What is left, and approvals from outside     | [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md), [EXTERNAL_APPROVALS.md](EXTERNAL_APPROVALS.md)                                                                         |
| 31     | All code in one JSON file                    | `node scripts/export-code.mjs <commit>`: made from the exact commit, with a fingerprint of the content, and given to the owner; not kept here                        |
| 34     | Demo kit that can be run again               | `tests/db/compliance` and `npm run compliance -- --kit`; Try a demo on the sign-in page; [UAT_PLAN.md](UAT_PLAN.md)                                                  |
| 35     | Compliance tests with the result under each  | Page `/admin/compliance-tests`, with an Excel file and a page to print                                                                                               |
| 36     | Results as data, rules covered, open defects | `evidence.json` and `evidence.csv` of `npm run compliance`; [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)                                                             |
