# 0002. Group code by business area (feature folders)

- Status: Accepted (owner approved the plan 2026-12-21)
- Date: 2026-12-21

## Context

Code is grouped by file type: pages in `src/app`, parts in `src/components/<group>`, helpers in
`src/lib`. One business area such as orders is spread over four folders, `components/portal` holds 24
files from 8 unrelated areas, and 143 files call the database directly from screens.

## Decision

Move to `src/features/<area>/{components,data,lib,index.ts}`, with `src/shared/` for look and small
helpers and `src/infra/` for Supabase, languages and caches. `src/app/` keeps only thin pages so URLs do
not change. An ESLint rule enforces the dependency direction described in `docs/ARCHITECTURE.md`.
The move happens one area per pull request, with no change in behaviour.

## Consequences

An area's code, data calls and rules sit in one folder; a change to one area cannot quietly reach into
another. Import paths change once for every moved file; `git mv` keeps file history.
