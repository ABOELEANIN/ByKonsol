<!-- Made by `npm run scorecard` from criteria.json. Do not edit by hand. -->

# Engineering scorecard

Measured 2026-12-23 at commit `9528b4d`. Self-assessed: this is not a certification.

- **Verified score: 56 of 100 (5.6 of 10)**
- Evidence completeness: 84% of the weight has a measured result
- Criteria met in full: 25 of 51

Points: pass gives all points, partial gives half, fail and unverified give none. Work that is tested but not live is partial.
A score of 100 needs every criterion met, including an independent security assessment, a verified restore and a representative
load test.

| Area                                  | Weight | Points |
| ------------------------------------- | ------ | ------ |
| Security and tenant isolation         | 20     | 12     |
| Business logic and data integrity     | 15     | 8      |
| Software architecture                 | 10     | 9      |
| Code quality and maintainability      | 10     | 6      |
| Automated testing                     | 15     | 7      |
| Performance and scalability           | 10     | 4      |
| Reliability and disaster recovery     | 10     | 4.5    |
| CI/CD and deployment governance       | 5      | 2.5    |
| Documentation and compliance evidence | 5      | 3      |

## Security and tenant isolation

| Id    | Weight | Requirement                                                                            | Threshold                                    | Measured by                                                           | Result                                                                                                                                           | Status     | Next step                                                    |
| ----- | ------ | -------------------------------------------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ------------------------------------------------------------ |
| SEC-1 | 4      | No person can read or change another organization's data                               | 0 problems over every table and function     | npm run test:tenant on a database built from nothing                  | 263 tables and 595 functions, 11 kinds of people: 0 problems in the automatic suite; the reading of all public functions by hand is not finished | partial    | ENG-003                                                      |
| SEC-2 | 3      | Nobody can do more or less than their role allows                                      | 0 differences from the agreed rights         | npm run test:roles                                                    | 7,364 table rights, 368 functions and 357 duties, 7 kinds of people: 0 differences                                                               | pass       | Keep                                                         |
| SEC-3 | 2      | No open finding of the code scanners or of the package audit                           | 0 open findings                              | security.yml (Semgrep, ESLint security, npm audit)                    | 0 open, 26 accepted with a reason; all read again on 23 Dec                                                                                      | pass       | PR 54: an accepted finding opens again when its code changes |
| SEC-4 | 1      | No secret in the repository                                                            | 0 findings                                   | security.yml, job secrets, every pull request                         | 0 findings                                                                                                                                       | pass       | Keep                                                         |
| SEC-5 | 2      | Confidential lists leave the browser at sign-out and after a change of rights          | 0 private lists left                         | tests/unit/cacheSignOut.test.ts, tests/db/process/15_cache_rights.sql | 0 left; live since 23 Dec 2026                                                                                                                   | pass       | Keep                                                         |
| SEC-6 | 1      | People never see a raw database error                                                  | 0 raw texts                                  | tests/unit/safeErrors.test.ts                                         | 0 raw texts; live since 23 Dec 2026                                                                                                              | pass       | Keep                                                         |
| SEC-7 | 1      | Speed measurements hold no customer reference, and their limit holds under concurrency | 0 identifiers, at most 500 names             | tests/unit/realSpeed.test.ts, tests/db/process/concurrent.sh          | 0 identifiers, the limit holds; live since 23 Dec 2026                                                                                           | pass       | Keep                                                         |
| SEC-8 | 3      | No open critical or high item in the private risk register                             | 0 open                                       | Private register, reviewed with the owner                             | Not all items are closed                                                                                                                         | fail       | Kept outside this public repository                          |
| SEC-9 | 3      | An independent party has assessed the security                                         | Report with no open critical or high finding | External report                                                       | Not done                                                                                                                                         | unverified | Owner decision (cost)                                        |

## Business logic and data integrity

| Id    | Weight | Requirement                                                                                                                           | Threshold                          | Measured by                                         | Result                                                                          | Status     | Next step                  |
| ----- | ------ | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------- | ---------- | -------------------------- |
| BUS-1 | 3      | The agreed business processes work as described                                                                                       | 0 failed checks                    | npm run test:process                                | 265 checks, 0 failed                                                            | pass       | Keep                       |
| BUS-2 | 4      | Every critical operation is tested for success, wrong input, no right, concurrency, repetition, partial failure, recovery and history | 100% of the matrix                 | Scenario matrix in BUSINESS_RULES.md                | Matrix not made yet, so coverage is unknown                                     | unverified | ENG-012                    |
| BUS-3 | 2      | A repeated or simultaneous message is handled once                                                                                    | 1 effect for n deliveries          | tests/db/process/14_trigger_once.sql, concurrent.sh | 1 effect, also for simultaneous deliveries; live since 23 Dec 2026              | pass       | Keep                       |
| BUS-4 | 2      | The database can be built from nothing and equals the live one                                                                        | Build without error, 0 differences | npm run db:rebuild; nightly npm run db:drift        | Build passes in 9 seconds; no nightly comparison has run yet in this repository | partial    | Read the first nightly run |
| BUS-5 | 2      | Tests notice mistakes in critical rules                                                                                               | Mutation score at least 80%        | Mutation test of the order, duty and tax rules      | Not measured                                                                    | unverified | ENG-013                    |
| BUS-6 | 2      | Every table keeps its history or states why not                                                                                       | 0 tables without either            | tests/db/process/05_history.sql                     | 0                                                                               | pass       | Keep                       |

## Software architecture

| Id    | Weight | Requirement                                                                         | Threshold       | Measured by                  | Result                                                                                                                                                                                                                            | Status  | Next step                                             |
| ----- | ------ | ----------------------------------------------------------------------------------- | --------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------- |
| ARC-1 | 3      | Areas use each other only through public entries; shared code never imports an area | 0 violations    | ESLint no-restricted-imports | 0                                                                                                                                                                                                                                 | pass    | Keep                                                  |
| ARC-2 | 3      | No query is built outside the data layer                                            | 0               | npm run structure:check      | 0; was 81                                                                                                                                                                                                                         | pass    | Keep                                                  |
| ARC-3 | 1      | No circular import                                                                  | 0               | ESLint import/no-cycle       | 0; the check is part of ESLint                                                                                                                                                                                                    | pass    | Keep                                                  |
| ARC-4 | 1      | Every lasting decision has a record                                                 | All             | docs/adr                     | 11 records                                                                                                                                                                                                                        | pass    | Keep                                                  |
| ARC-5 | 2      | Input checks and error handling are done one way in every API route                 | 38 of 38 routes | Review of src/app/api        | Input: 38 of 38 (29 read input through src/infra/http/input.ts, 9 take none; ESLint rule local/checked-input). Errors: database messages are replaced in one place, but routes answer in two shapes ({ error } and { ok, error }) | partial | Give error answers one shape without breaking callers |

## Code quality and maintainability

| Id    | Weight | Requirement                                   | Threshold                                             | Measured by                      | Result                                                | Status | Next step |
| ----- | ------ | --------------------------------------------- | ----------------------------------------------------- | -------------------------------- | ----------------------------------------------------- | ------ | --------- |
| COD-1 | 2      | Strict types and code rules without errors    | 0 errors, 0 warnings                                  | tsc --noEmit, eslint .           | 0 and 0                                               | pass   | Keep      |
| COD-2 | 1      | No explicit any in handwritten code           | 0                                                     | npm run any:check                | 0                                                     | pass   | Keep      |
| COD-3 | 1      | No unjustified double type assertion          | 0                                                     | ESLint local/no-double-assertion | 0; one is left, in the function that gives the reason | pass   | Keep      |
| COD-4 | 1      | Every switched-off rule says why              | 0 without a reason                                    | ESLint local/off-needs-reason    | 0; a local ESLint rule checks it                      | pass   | Keep      |
| COD-5 | 2      | Functions stay readable                       | 0 over 300 lines; over 100 only with a reason         | npm run structure:check, ESLint  | 72 over 300; 262 over 100                             | fail   | ENG-008   |
| COD-6 | 1      | Functions stay simple                         | Complexity at most 10, nesting at most 3, or a reason | ESLint complexity and max-depth  | 366 over 10 (20 over 50); 39 nested deeper than 3     | fail   | ENG-008   |
| COD-7 | 1      | Little duplicated code                        | Below 2%                                              | jscpd                            | 3.02% (4,312 lines)                                   | fail   | ENG-009   |
| COD-8 | 1      | No dead code and no unused production package | 0                                                     | npm run unused:check (knip)      | 0 unused packages, exports and types                  | pass   | Keep      |

## Automated testing

| Id    | Weight | Requirement                                                                      | Threshold                              | Measured by                                | Result                                                                           | Status     | Next step                  |
| ----- | ------ | -------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------- | ---------- | -------------------------- |
| TST-1 | 3      | All mandatory tests pass                                                         | 100%                                   | Every suite of check, database and screens | 165 unit, 265 process, 15 smoke, 4 Python: all passed                            | pass       | Keep                       |
| TST-2 | 3      | Unit tests reach the code                                                        | 90% of lines                           | vitest --coverage over all of src          | 9.0% of all lines (85.7% of the seven selected parts)                            | fail       | ENG-014                    |
| TST-3 | 2      | Unit tests reach the branches                                                    | 85% of branches                        | vitest --coverage over all of src          | 7.4% of all branches (72.4% of the selected parts)                               | fail       | ENG-014                    |
| TST-4 | 3      | Screens open signed in, dark and light, and pass the automatic WCAG 2.2 AA rules | 0 violations                           | npm run test:screens                       | 0 violations in the check of 23 Dec                                              | pass       | Keep                       |
| TST-5 | 1      | An unintended change of the look is noticed                                      | Picture comparison of the main screens | None yet                                   | Not implemented                                                                  | fail       | ENG-015                    |
| TST-6 | 1      | Every text exists in the languages kept in the repository                        | 0 missing                              | npm run i18n:check                         | 0 of 4,405 missing in 5 dictionaries; the other 6 languages live in the database | pass       | Keep                       |
| TST-7 | 2      | A person has used the main journeys with a screen reader and in Arabic           | No blocker                             | Manual record                              | Not done                                                                         | unverified | Owner or an outside tester |

## Performance and scalability

| Id    | Weight | Requirement                      | Threshold                                     | Measured by                                             | Result                                             | Status     | Next step                                   |
| ----- | ------ | -------------------------------- | --------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------- | ---------- | ------------------------------------------- |
| PER-1 | 2      | No page is too heavy             | At most 240 KB per page                       | npm run test:weight                                     | 0 of 72 pages over the limit                       | pass       | Keep                                        |
| PER-2 | 3      | Real people get the agreed speed | P75: LCP 2.5 s, INP 200 ms, CLS 0.10          | /admin/speed (audit.real_speed)                         | Collected since 22 Dec; too few visits for a P75   | unverified | Read after 7 days                           |
| PER-3 | 4      | The service holds its load       | P95 at 50 to 2,000 people, failure below 0.1% | Load test in a separate environment with synthetic data | Database only, 100 and 500 people, on a local copy | partial    | A staging project is needed: owner decision |
| PER-4 | 1      | Standard database calls are fast | P95 at most 100 ms                            | Database statistics                                     | Some list calls take 0.4 to 2.2 s                  | fail       | PR 50 and later                             |

## Reliability and disaster recovery

| Id    | Weight | Requirement                       | Threshold                               | Measured by     | Result                                                         | Status     | Next step             |
| ----- | ------ | --------------------------------- | --------------------------------------- | --------------- | -------------------------------------------------------------- | ---------- | --------------------- |
| REL-1 | 2      | A backup is made every night      | 100% of nights                          | Backup job      | Nightly and encrypted; success rate over a month not known yet | partial    | Read after 30 days    |
| REL-2 | 3      | A backup can be restored          | All tables, checked                     | Restore drill   | 21 Dec: 301 of 301 tables                                      | pass       | Repeat every month    |
| REL-3 | 2      | Little data is lost in a disaster | RPO 15 minutes                          | Backup interval | 24 hours                                                       | fail       | Owner decision (cost) |
| REL-4 | 2      | The service is back soon          | RTO 60 minutes, app rollback 10 minutes | Timed exercise  | Not timed                                                      | unverified | ENG-016               |
| REL-5 | 1      | An outage is noticed              | Within 5 minutes                        | uptime.yml      | Checked every hour                                             | partial    | ENG-016               |

## CI/CD and deployment governance

| Id    | Weight | Requirement                                               | Threshold        | Measured by                        | Result                                                                              | Status  | Next step               |
| ----- | ------ | --------------------------------------------------------- | ---------------- | ---------------------------------- | ----------------------------------------------------------------------------------- | ------- | ----------------------- |
| CIC-1 | 2      | Every pull request runs all mandatory checks              | All              | check, screens, security, database | All run                                                                             | pass    | Keep                    |
| CIC-2 | 1      | Each release has notes and a parts list                   | Every release    | release.yml                        | The job exists; no release has been made                                            | fail    | Run at the next go-live |
| CIC-3 | 1      | Complexity, duplication, dead code and cycles cannot grow | A check for each | check.yml                          | Size, queries, dead code and cycles have a check; complexity and duplication do not | partial | ENG-008, ENG-009        |
| CIC-4 | 1      | Development, staging and production are separate          | Three databases  | Environment list                   | No separate staging database                                                        | fail    | Owner decision (cost)   |

## Documentation and compliance evidence

| Id    | Weight | Requirement                                         | Threshold             | Measured by                        | Result                         | Status  | Next step            |
| ----- | ------ | --------------------------------------------------- | --------------------- | ---------------------------------- | ------------------------------ | ------- | -------------------- |
| DOC-1 | 2      | The agreed documents exist and are current          | 16 of 16              | docs/                              | See README.md in this folder   | partial | ENG-017              |
| DOC-2 | 2      | Rules, rights and API are described from the source | Generated and checked | docs/                              | Database dictionary only       | partial | ENG-017              |
| DOC-3 | 1      | Standards are mapped to evidence                    | 6 of 6 standards      | Private compliance pages, ADR 0007 | Self-assessed, never certified | pass    | Repeat every quarter |
