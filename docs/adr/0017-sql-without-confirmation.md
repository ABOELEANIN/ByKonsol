# 0017. Threads run SQL through a script with its own key

- Status: Accepted
- Date: 2026-12-25

## Context

[ADR 0016](0016-database-changes-by-workflow.md) covers merged migrations on the live database. All other SQL, including everything on
the test database, still went through a connection that asks the owner to confirm deleting, and stood still when the owner was away.

## Decision

`scripts/db/run-sql.mjs` sends SQL to both databases through the Supabase Management API. The key is a token for these two projects
with the database permission only. The cloud environment adds it to the request, so it is in no file and no session can read it. The
test database takes any SQL. The live database is read only, unless the thread holds the `DB` lane; the rule for backups is that of the workflow.

A second workflow for the test database was not made: it would need another secret, and its files and logs would be public.

## Consequences

Nobody waits for a confirmation. Every session in that cloud environment can reach both databases, and the rules for the live one are
kept by the script, not by the key. Deleting the token ends the access.
A delete runs without a question to anybody (owner, 25 December 2026); a wrong one is undone from the backup taken before it.
