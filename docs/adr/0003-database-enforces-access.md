# 0003. The database enforces access, not the screens

- Status: Accepted
- Date: 2026-12-21 (recorded; in force since the start)

## Context

The browser talks to Supabase directly with a public key, so anything the screen hides can still be
asked for by hand.

## Decision

Every access rule lives in the database: row level security on tables and checks inside `fn_*`
functions. Screens only hide what a user cannot use, for convenience.

## Consequences

Security reviews look at the database, not the React code. A new table or function needs its policy or
check before the app uses it.
