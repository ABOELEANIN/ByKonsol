# 0010. `any` is removed area by area and may not grow

- Status: Accepted
- Date: 2026-12-22

## Context

`any` switches TypeScript's checks off for a value. On 22 Dec 2026, after every file over 1,000 lines was
split, the app code still had 773 uses of `any`, mostly for database rows and JSON answers. Banning it in
one step would mean rewriting most screens at once, which is risky and hard to test.

## Decision

- `scripts/any-count.mjs` (CI step "No new `any`") counts `any` per area and fails when an area has more than
  `scripts/any-baseline.json` allows. After removing some, run `npm run any:update` and commit the baseline.
- Folders that reach zero go into `TYPED` in `eslint.config.mjs`, where `@typescript-eslint/no-explicit-any`
  is an error. Since 22 Dec 2026: `src/infra/**` and `src/shared/**`, except the generated
  `database.types.ts` and `src/infra/http/body.ts` (API request bodies, typed together with the API routes).
- Since the end of the step-by-step work (22 Dec 2026) `TYPED` is all of `src/**` (773 uses at the start,
  31 left; 6 after the admin screens and `infra/http/body.ts` were typed, 5 after custody, 4 after legal,
  0 after the items screens). `TYPED_EXCEPT` holds only the generated `database.types.ts`. Screens that
  read JSON from a database function use one row type per screen area (for example `LegalRow`,
  `SetupRow`) that lists the fields the screen reads; a form that starts with only some fields uses
  `asRow()` instead of `as any`.
- Replace `any` with the generated database types (`Database`, `RpcArgs`), a small local type for the fields
  the code reads, or `unknown` plus a check. Do not hide it with `as any` or a disable comment.

## Consequences

Each area can be typed in its own small change and goes live like any other change. The count only goes down.
