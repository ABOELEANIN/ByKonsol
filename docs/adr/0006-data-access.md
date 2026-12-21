# 0006. Each feature calls the database only from its data/ folder

- Status: Accepted
- Date: 2026-12-21

## Context

On 21 Dec 2026, 143 files called `.from()` or `.rpc()` directly, often deep inside screens. A change to a
table or function meant searching the whole app, and no database call could be tested without a screen.

## Decision

Inside `src/features/<area>/`, only files in `data/` call `.rpc()`, `.from()` or `.storage`. Each data
function takes the typed client (`Db` from `src/infra/supabase/types.ts`) as its first argument, names the
`schema.table` or function it reaches in a comment, and returns the Supabase query unchanged so callers get
the same `{ data, error }` answer and types. Arguments of a database function use `RpcArgs<'fn_name'>`, so a
renamed or changed argument fails the type check. ESLint (`no-restricted-syntax`) enforces the rule for every
feature folder; code not yet moved into `features/` is not checked until its area moves.

## Consequences

A database change touches one folder per area, and data functions can get unit tests without a browser.
Screens still own loading state and messages. The rule makes moving an area slightly larger, because its
calls move into `data/` in the same step or the one after.

## Update, 21 Dec 2026 (step 15)

The rule now covers all of `src/`, not only `features/`. Besides `src/features/<area>/data/`, two places may
talk to the database: `src/shared/data/` (shared pickers and table layouts, used by `src/shared/ui`) and
`src/infra/` (clients and session). URL pages read through a feature's `pages.ts` entry and API routes through
its `api.ts` entry (server side only; data functions there take `AnyDb`, any typed client including the service
role). API routes start a table or storage query from a named handle such as `waMessagesTable(db)`, so each
area's tables are listed in one file. The sign-in and access screens (login, auth callback, security, act as,
internal as, session guard, mobile preview) are listed as exceptions in `eslint.config.mjs` until they move.
