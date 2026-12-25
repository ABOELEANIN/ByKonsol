## What changes

<!-- One or two sentences: what a user or developer will notice. -->

## Area and type

<!-- e.g. refactor(orders), fix(customs) — see CONTRIBUTING.md -->

## Checklist

- [ ] Type check, ESLint, Prettier and build pass (CI is green)
- [ ] `npm run i18n:check` passes: new texts are in all 11 files of `src/infra/i18n/dict/` (12 languages)
- [ ] New `.from()` / `.rpc()` names added to `scripts/db-types/` and `npm run db:types` run
- [ ] No client data, no names or ID numbers of people, no open security risks: this repository is public
- [ ] Database changes are files in `supabase/migrations/` and are listed below (or "none")
- [ ] Checked on https://bykonsol-test.vercel.app (full page URL below)

## Database changes

none

## Test page

https://bykonsol-test.vercel.app/
