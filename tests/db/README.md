# Database tests

They run on a throw-away PostgreSQL 17 that is built from this repository (`npm run db:rebuild`), never on the live database.

## Tenant access (`npm run test:tenant`)

Can anybody reach another organization? The test fills every table with one row for organization A and one for B, and then
tries as 11 kinds of people (manager, director, internal user, partner, removed user, someone who only signed up, a visitor):

| File               | What it tries                                                                       |
| ------------------ | ----------------------------------------------------------------------------------- |
| `01_fixture.sql`   | makes the organizations, the people and the rows                                    |
| `02_tables.sql`    | read, change, delete, add and hand over rows of B in every table                    |
| `03_functions.sql` | call every function the person may call, with B's ids                               |
| `04_verdict.sql`   | compares what got through with `reviewed.txt`, and checks that the test still works |

New tables and functions are tested without any work: the lists come from the database.

**It fails with `GAP`.** Somebody can reach data that is not theirs. Fix the policy or the function. Only when the data is meant
for everybody, add a line with the reason to `reviewed.txt`; a reviewer has to agree.

**It fails with `NOT TESTED`.** The fixture could not make a sample row for a new table. Help it in `01_fixture.sql`.

**Writing an access check:** answer true or false, never null. `if not check(...) then raise` lets a null through. End with
`coalesce(..., false)`.
