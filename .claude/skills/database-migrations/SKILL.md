---
name: database-migrations
description: Safe PostgreSQL migrations - adding, renaming and removing columns, backfills, locks and rollback plans. Use when writing or planning a schema or data migration.
metadata:
  origin: ECC
---

## ByKonsol rules come first

Where this text and the repository differ, `CONTRIBUTING.md`, `docs/ARCHITECTURE.md`, `docs/adr/` and `supabase/README.md` win.

- One file per change: `supabase/migrations/<UTC time as YYYYMMDDHHMMSS>_<name>.sql`, without `begin` or `commit`, starting with
  `set local lock_timeout = '3s';` when it changes an existing table.
- The `db-change` workflow runs each file in one transaction. `CREATE INDEX CONCURRENTLY` and batches with `COMMIT`, both shown
  below, therefore do not work in a migration file. On our small tables a normal index and a single update are enough.
- Test on `ByKONSOL-test`, then take the `DB` lane. Never run a migration on the live database by hand.
- The repository is public: no rows with customer data in a migration.

# Database Migration Patterns

Safe, reversible database schema changes for production systems.

## When to Activate

- Creating or altering database tables
- Adding/removing columns or indexes
- Running data migrations (backfill, transform)
- Planning zero-downtime schema changes

## Core Principles

1. **Every change is a migration** — never alter production databases manually
2. **Migrations are forward-only in production** — rollbacks use new forward migrations
3. **Schema and data migrations are separate** — never mix DDL and DML in one migration
4. **Test migrations against production-sized data** — a migration that works on 100 rows may lock on 10M
5. **Migrations are immutable once deployed** — never edit a migration that has run in production

## Migration Safety Checklist

Before applying any migration:

- [ ] Undo SQL is written, or the change is marked as not reversible
- [ ] Lock modes and expected hold times reviewed; use concurrent operations where supported
- [ ] On populated tables, new columns are nullable or have defaults compatible with their constraints
- [ ] Indexes created concurrently (not inline with CREATE TABLE for existing tables)
- [ ] Data backfill is a separate migration from schema change
- [ ] Tested against a copy of production data
- [ ] Rollback plan documented

## PostgreSQL Patterns

### Adding a Column Safely

```sql
-- Nullable column: no table rewrite, but takes ACCESS EXCLUSIVE lock
ALTER TABLE users ADD COLUMN avatar_url TEXT;

-- PostgreSQL 11+: a non-volatile default avoids a table rewrite
-- Still takes ACCESS EXCLUSIVE lock and may wait for other transactions
ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT true;

-- BAD on a populated table: existing rows would have NULL in the new column
ALTER TABLE users ADD COLUMN role TEXT NOT NULL;
-- Fails with not_null_violation (SQLSTATE 23502); does not backfill existing rows
```

Avoiding a table rewrite does not mean avoiding locks. These `ADD COLUMN`
operations take an `ACCESS EXCLUSIVE` lock, held until the transaction ends.
Keep the transaction short and use an appropriate `lock_timeout` to bound lock
acquisition waits. A volatile default such as `clock_timestamp()` requires a
table rewrite; the PostgreSQL 11+ fast path applies to non-volatile defaults.
Adding a `NOT NULL` column without a default can succeed on an empty table.

Reference: [PostgreSQL ALTER TABLE](https://www.postgresql.org/docs/current/sql-altertable.html).

### Adding an Index Without Downtime

```sql
-- BAD: Blocks writes on large tables
CREATE INDEX idx_users_email ON users (email);

-- GOOD: Non-blocking, allows concurrent writes
CREATE INDEX CONCURRENTLY idx_users_email ON users (email);

-- Note: CONCURRENTLY cannot run inside a transaction block
-- Most migration tools need special handling for this
```

### Renaming a Column (Zero-Downtime)

For a pure rename (both columns represent the same value), use expand-contract.
Keep `username` authoritative until the read cutover:

```sql
-- Step 1: Expand (migration 001)
ALTER TABLE users ADD COLUMN display_name TEXT;

-- Step 2: Deploy app v2: read username, write BOTH columns atomically.
-- Cover every INSERT/UPDATE path, including jobs, imports, and admin tools.
-- Drain old-only writers and their in-flight transactions before backfilling.

-- Step 3: Backfill in bounded primary-key ranges (separate data migration).
-- Example range; advance bounds to cover every existing id.
BEGIN;
SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
SET LOCAL lock_timeout = '2s';
UPDATE users SET display_name = username
WHERE id > 0 AND id <= 10000
  AND display_name IS DISTINCT FROM username;
COMMIT;

-- Step 4: Validate AFTER all ranges complete, while dual writes continue.
-- Require zero mismatches before switching reads.
SELECT count(*) AS mismatched_rows FROM users
WHERE display_name IS DISTINCT FROM username;

-- Step 5: Deploy app v3: read display_name, still write BOTH columns.
-- Keep dual writes throughout the rollback window.

-- Step 6: After the rollback window, stop backfill/reconciliation workers.
-- Transfer required constraints/indexes/dependencies to the new column.
-- Make old-column constraints compatible with new-only INSERTs/UPDATEs.
-- Drain non-app readers of username and their in-flight transactions first.
-- Then deploy app v4 using ONLY display_name; drain remaining old-column users.

-- Step 7: Contract in a separate migration after checking dependencies.
ALTER TABLE users DROP COLUMN username;
```

Commit each range independently; checkpoint only after commit and retry failed
batch transactions. Choose bounds for the actual key space (including zero or
negative IDs if present). `IS DISTINCT FROM` repairs stale non-NULL values and
handles NULL pairs without repeatedly updating them. Do not fetch `username`
into application memory and later write that stale snapshot: copy the target
row's current value in the same `UPDATE`. At Read Committed, concurrent updates
serialize on the row and PostgreSQL rechecks the predicate after waiting.

Deploying dual writes does not repair earlier drift by itself. Finish draining
old-only writers before backfill, and validate parity before read cutover. Once
new-only writes start, the old column may be stale: do not restart this backfill
or roll back to old readers without a reconciliation plan. The timeline below
represents deployment gates, not guaranteed elapsed time or lock-free DDL.

Reference: [PostgreSQL Read Committed behavior](https://www.postgresql.org/docs/current/transaction-iso.html#XACT-READ-COMMITTED).

### Removing a Column Safely

```sql
-- Step 1: Remove all application references to the column
-- Step 2: Deploy application without the column reference
-- Step 3: Drop column in next migration
ALTER TABLE orders DROP COLUMN legacy_status;
```

### Large Data Migrations

```sql
-- BAD: Updates all rows in one transaction (locks table)
UPDATE users SET normalized_email = LOWER(email);

-- GOOD: Batch update with progress
DO $$
DECLARE
  batch_size INT := 10000;
  rows_updated INT;
BEGIN
  LOOP
    UPDATE users
    SET normalized_email = LOWER(email)
    WHERE id IN (
      SELECT id FROM users
      WHERE normalized_email IS NULL
      LIMIT batch_size
      FOR UPDATE SKIP LOCKED
    );
    GET DIAGNOSTICS rows_updated = ROW_COUNT;
    RAISE NOTICE 'Updated % rows', rows_updated;
    EXIT WHEN rows_updated = 0;
    COMMIT;
  END LOOP;
END $$;
```

## Zero-Downtime Migration Strategy

For critical production changes, follow the expand-contract pattern:

```
Phase 1: EXPAND
  - Add new column/table (nullable or with default)
  - Deploy: app reads OLD, writes BOTH atomically
  - Drain old-only writers and in-flight transactions
  - Backfill in committed batches, then verify parity

Phase 2: MIGRATE
  - Deploy: app reads from NEW, writes to BOTH
  - Monitor parity and retain dual writes throughout the rollback window

Phase 3: CONTRACT
  - End rollback window; stop backfill and migrate constraints/dependencies
  - Drain non-app old-column readers and their in-flight transactions
  - Deploy: app only uses NEW; drain remaining old-column users
  - Drop old column/table in separate migration
```

### Timeline Example

```
Day 1: Migration adds new_status column (nullable)
Day 1: Deploy app v2 — reads status, writes both columns atomically
Day 2: Drain old-only writers; backfill in batches; require zero mismatches
Day 3: Deploy app v3 — reads new_status, still writes both columns
Day 7: End rollback window; stop backfill; migrate constraints/dependencies
Day 7: Drain non-app old-column readers and their in-flight transactions
Day 7: Deploy app v4 — only uses new_status; drain remaining old-column users
Later: Separate migration drops status after all contract gates pass
```

## Anti-Patterns

| Anti-Pattern                                              | Why It Fails                                   | Better Approach                            |
| --------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------ |
| Manual SQL in production                                  | No audit trail, unrepeatable                   | Always use migration files                 |
| Editing deployed migrations                               | Causes drift between environments              | Create new migration instead               |
| Adding NOT NULL column without default to populated table | Fails because existing rows would contain NULL | Add nullable, backfill, then set NOT NULL  |
| Inline index on large table                               | Blocks writes during build                     | CREATE INDEX CONCURRENTLY                  |
| Schema + data in one migration                            | Hard to rollback, long transactions            | Separate migrations                        |
| Dropping column before removing code                      | Application errors on missing column           | Remove code first, drop column next deploy |
