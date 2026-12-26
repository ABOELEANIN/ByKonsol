# Database tests

They run on a throw-away PostgreSQL 17 that is built from this repository (`npm run db:rebuild`), never on the live database.

## Tenant access (`npm run test:tenant`)

Can anybody reach another organization? The test fills every table with one row for organization A and one for B, and then
tries as 11 kinds of people (manager, director, internal user, partner, removed user, someone who only signed up, a visitor):

| File                     | What it tries                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| `01_fixture.sql`         | makes the organizations, the people and the rows                                           |
| `02_tables.sql`          | read, change, delete, add and hand over rows of B in every table                           |
| `03_functions.sql`       | call every function the person may call, with B's ids                                      |
| `03_person_ids.sql`      | ask for people by ID card and passport number: a name only inside the own organizations    |
| `03_without_account.sql` | the same questions by people without an active account, with unknown ids and by tax number |
| `04_verdict.sql`         | compares what got through with `reviewed.txt`, and checks that the test still works        |

It runs twice: with every column filled, and with the optional links empty (nobody assigned, no approver).

New tables and functions are tested without any work: the lists come from the database.

**It fails with `GAP`.** Somebody can reach data that is not theirs. Fix the policy or the function. Only when the data is meant
for everybody, add a line with the reason to `reviewed.txt`; a reviewer has to agree.

**It fails with `NOT TESTED`.** The fixture could not make a sample row for a new table. Help it in `01_fixture.sql`.

**Writing an access check:** answer true or false, never null. `if not check(...) then raise` lets a null through. End with
`coalesce(..., false)`.

## Roles inside one organization (`npm run test:roles`)

What may each of seven people do with the data of their own organization: Super Admin, Logistics Manager, Department Manager,
internal user, external partner, inactive user, unassigned user? Both sides are checked: what must work and what must be refused.

| File                     | What it checks                                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `roles/02_rights.sql`    | read, add, change and delete in every table                                                                    |
| `roles/04_functions.sql` | every function that changes a row, for everybody who may call it                                               |
| `roles/rights.txt`       | the agreed answer, one line per right. `npm run test:roles -- --update` writes it again; review the difference |
| `roles/duties.sql`       | the daily work, one line per operation with the intended answer for each of the seven                          |

A Department Manager is an internal user to whom others report (`users.manager_id`). The app gives no extra rights for that, and
the test holds it to it. New tables and functions are included without any work; a new operation of a screen gets a line in `duties.sql`.

## Do the tests notice a mistake? (`npm run test:mutation:db`)

Puts one deliberate mistake at a time into the rules listed in `mutation.json` (a `=` becomes `<>`, a refusal disappears, ...), runs
the process tests on a copy and lists the mistakes that no test noticed. It takes about 8 minutes on 4 processors, so it is not part
of the checks of a pull request: run it after a change to one of these rules, or for one rule with
`npm run test:mutation:db -- cst.fn_duty_pct`. It fails below the agreed share.

## Business processes (`npm run test:process`)

A small world (`process/01_world.sql`): a client with a manager, a purchaser, a seller and a warehouse person, its vendor, and
an organization that must see nothing. The tests act as these people, with the functions that the screens call:

| File                             | What it checks                                                                                 |
| -------------------------------- | ---------------------------------------------------------------------------------------------- |
| `02_orders.sql`                  | orders by hand and from Excel, new partners, connections, order links                          |
| `03_shipments.sql`               | a process step by step, forms, documents, WhatsApp alerts, pause and cancel                    |
| `04_customs_mail.sql`            | invoices, ICD and ECD declarations, e-mails with a fake sender, registration                   |
| `05_history.sql`                 | every table has a change history or a reason why not, no id numbers in it                      |
| `09_deploy_lanes.sql`            | threads take turns: one per lane, a test run and a backup before a change, time limits, report |
| `10_registration.sql`            | first form to manager: who decides, holds, refusals; recovery e-mail and forgot password       |
| `11_units.sql`                   | fixed factors, packages without one, other spellings of a unit                                 |
| `12_names.sql`                   | list names in 12 languages: filled in, translated by the job, corrected by hand                |
| `13_currencies.sql`              | exchange rates in the currency list, rates without a date, budget rates                        |
| `13_fast_lists.sql`              | kept lists and counts equal a fresh read, follow changes, stay in the organization             |
| `14_documents.sql`               | own documents, CargoX types and UN codes in one list                                           |
| `14_fx_daily.sql`                | daily exchange rates: the switch, a good answer, bad answers                                   |
| `15_names.sql`                   | names of organizations asked by id equal the whole list, and only the visible ones             |
| `17_operations.sql`              | each operation: broken off halfway, again, wrong input, who did it                             |
| `18_rules.sql`                   | duty, tax, custody, recipe versions, invoice lines and orders, value by value                  |
| `39_loops.sql`                   | an arrow back to an earlier step: rounds, pause, skip, rewind, test runs, endless loops        |
| `matrix.txt`                     | the operations against eight cases; a case without a proof fails the run                       |
| `16_org_types.sql`               | organization types: from a role, chosen by hand, filter and counts                             |
| `19_own_language.sql`            | texts typed in one language, kept in 12: goods, categories, departments, Master Data, screens  |
| `concurrent.sh`                  | two people at the same moment: same order number, same step, yes and no, numbers, the queue    |
| `23_wecom.sql`                   | WeCom: who reads and answers, 5 answers in 48 hours, a message only once, filing on a shipment |
| `61_contracts_and_approvals.sql` | prices in steps, taxes, service levels, handing over approvals, late ones                      |
| `99_verdict.sql`                 | the failed checks, and how many functions of each process ran (`coverage.txt` has the limits)  |

Nothing is sent: the fake sender only confirms. Add a check with `t.ok(area, what, true or false)`, or with
`t.refused(area, what, sql, message)` for something that must be stopped.

## Many people at once (`npm run test:load`)

Fills a copy of the test database with made-up data (`load/01_data.sql`: 8,000 organizations, 23,000 items, 41,000 ports, 40,000 orders,
5,000 shipments) and lets 100, 200 and 500 people open the main screens. Each person opens one every 10 seconds on average.
A screen is one file in `load/screens`; the number at the end of its name says how often it is opened. Run `db:rebuild` and
`test:process` first. It is not part of the checks of a pull request: run it before a change to a function that many screens call.

## Compliance tests

`npm run compliance` builds a throw-away database from this repository, puts the tests of `tests/db/compliance/` on it, runs them and writes
`evidence.json` and `evidence.csv` to `reports/compliance`. Every expected figure is worked out by hand in the test itself, never by the function under
test. The run also judges five planted mistakes: a report that calls one of them good keeps the release gate shut. Exit code 1 means not good.

- `npm run compliance -- --from <database>` starts from a database that is built already (about a minute)
- `-- --module EZN`, `-- --scenario P01-P30`, `-- --test P05` run a part; the gate stays shut, because the rest was not run
- `-- --mismatch` changes one expected figure by a cent: the run has to fail
- `-- --kit` prints the tests as one piece of SQL. With them the page ADMINISTRATION › COMPLIANCE TESTS of a test system can start runs

| File               | What it holds                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------ |
| `01_kit.sql`       | How a test is written, compared and taken back                                             |
| `02_world.sql`     | The made-up organizations, people, orders and lots                                         |
| `10_filing.sql`    | P01 to P30, what can be declared at customs                                                |
| `20_year.sql`      | F01 to F12, the money of a fiscal year, twice                                              |
| `21_year_more.sql` | Y01 to Y11, the boundaries of the year, the guarantee and the payment                      |
| `30_modules.sql`   | At least one example for each of the 12 modules                                            |
| `80_catalog.sql`   | The rules, which test proves which, the check of the report itself, and the worker of runs |

The tests are never a migration and never reach the live database: `db:sql -- live` refuses them, and the page there only shows evidence that was
brought in (ADR 0028).
