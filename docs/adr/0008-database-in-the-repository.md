# 0008. The database structure lives in this repository

- Status: Accepted
- Date: 2026-12-22

## Context

Database changes were applied to the live database and kept only in its own history and in the backup repository. Nobody
could build the database from the app repository, test access rules without touching live data, or notice a change made
by hand.

## Decision

- `supabase/schema/baseline.sql` holds the full structure; every later change is a file in `supabase/migrations/`.
- GitHub builds the database from these files on an empty PostgreSQL 17 whenever they change, and every night.
- Supabase's own parts (`auth`, `storage`, `vault`, `net`, `cron`) are replaced by a small stand-in, so the build needs no
  Supabase account, no password and no paid test project, and cannot send anything out.
- Every night the live database lists its objects with an md5 each. The Database check reads one md5 per group with the
  public key and fails when the live database and the repository differ.

## Consequences

- Threads and people add the migration file in the same pull request as the code that needs it.
- The check says which group differs, not which object: object names stay private. `supabase/README.md` explains how to find it.
- The stand-in covers only what the app uses. A new use of a Supabase feature may need a line in `platform.sql`.
