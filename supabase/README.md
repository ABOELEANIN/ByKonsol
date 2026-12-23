# The database in this repository

The whole database structure can be built from these files, without the live database. GitHub does it on every change
and every night ([Database check](../.github/workflows/database.yml)).

| Path                     | What it is                                                                                                                              |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `schema/platform.sql`    | Stand-in for what Supabase provides (roles, `auth`, `storage`, `vault`, `net`, `cron`). For test databases only; it sends nothing out   |
| `schema/baseline.sql`    | Structure of the app schemas: `public`, `core`, `item`, `md`, `intel`, `audit`, `cst`, `ops`. Made by `pg_dump`; do not edit it by hand |
| `schema/outside.sql`     | Storage buckets and policies, triggers on `auth` tables, scheduled jobs                                                                 |
| `schema/fingerprint.sql` | One md5 per object, to compare two databases                                                                                            |
| `migrations/`            | Every change since the baseline, in order: `<version>_<name>.sql`                                                                       |
| `sql/`                   | Older scripts, already part of the baseline, with their rollbacks. Kept for reference; not run                                          |

There is no table data here.

## Change the database

1. Write the change as `migrations/<UTC time as YYYYMMDDHHMMSS>_<name>.sql`. Start a change to an existing table with
   `set local lock_timeout = '3s';`, so that it gives up instead of making the app wait behind a running backup.
2. Build it: `npm run db:rebuild` (needs PostgreSQL 17 on your machine; the push does the same on GitHub).
   Then `npm run test:tenant`: can anybody reach another organization? See [tests/db](../tests/db/README.md).
3. After the owner's "go live", take the `DB` lane ([deploy lanes](../docs/deploy-lanes.md)) merge, and start the `db-change` workflow, which applies the file to the live database.

## Build it on your machine

```bash
PGHOST=localhost PGUSER=postgres PGPASSWORD=... npm run db:rebuild
```

It drops and rebuilds the database `bykonsol_test`, and refuses to run against another machine.

## When the check finds a difference

Every night the live database makes a list of its objects (`audit.schema_fingerprint`), and the Database check compares
it with a database built from this folder. A failed run says which kind of object differs, for example `policy public`.

- **Migrations on the live database, not in `supabase/migrations`:** add the missing file. The backup repository keeps
  every live migration in its `migrations/` folder.
- **Migration in the repository, not on the live database:** it is waiting for "go live", or the last step was forgotten.
- **Different, with no missing migration:** somebody changed the live database directly. Find the object by comparing the
  rows of `audit.schema_fingerprint` with the output of `schema/fingerprint.sql`, then write the change as a migration
  or undo it.

## Renew the baseline

When `migrations/` gets long: run the `schema-snapshot` workflow of the backup repository, copy its `schema/schema.sql` to
`baseline.sql` (without the line `CREATE SCHEMA public;`) and its `schema/outside.sql` here, delete the migrations it already
contains, and set the new baseline version in `public.fn_schema_fingerprint` with a migration.
