# Contributing

How to change the ByKonsol app. Read [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) first for where code
belongs, and [`docs/adr/`](docs/adr/README.md) for why.

## Branches

- `main` is what production runs, or will run with the next deploy: merge only what the owner said "go live" for. Never push to
  it directly.
- One branch per change: `claude/<topic>` for AI threads, `<name>/<topic>` for people. Keep a branch to
  one change; rebase it on `main` before its test build.

## Commit messages (Conventional Commits 1.0)

```
<type>(<area>): <what changed, in the present tense>

Optional body: why, and anything a reviewer must know.
```

| Type       | Use for                                            |
| ---------- | -------------------------------------------------- |
| `feat`     | Something new a user can see or use                |
| `fix`      | A bug fix                                          |
| `refactor` | Code moved or reshaped with no change in behaviour |
| `perf`     | Faster or lighter, same behaviour                  |
| `docs`     | Documentation only                                 |
| `test`     | Tests only                                         |
| `build`    | Dependencies, build or deploy settings             |
| `ci`       | GitHub Actions checks                              |
| `chore`    | Anything else that does not touch the app          |

`<area>` is the business area from `docs/ARCHITECTURE.md` (orders, shipments, flows, customs, items,
my-map, ...), or `app`, `i18n`, `db-types` for cross-cutting changes. Example:
`fix(orders): keep the supplier when an Excel row has no incoterm`.

Checked on every pull request by `.github/workflows/commits.yml` (`node scripts/check-commits.mjs origin/main`
runs the same check locally). For now a wrong message only gives a warning; it will become an error once the
branches opened before this rule are merged.

## Versions and changelog (Semantic Versioning 2.0)

- A release is a git tag `vMAJOR.MINOR.PATCH` on `main`, made at go-live: `feat` raises MINOR, `fix` and `perf`
  raise PATCH, a `!` after the type (a breaking change, such as a removed page or URL) raises MAJOR.
- `node scripts/changelog.mjs` prints the changes since the last tag, grouped by type; paste it at the top of
  `CHANGELOG.md` with the new version.
- At go-live, run the **Release** workflow (`.github/workflows/release.yml`) with the version and the Vercel
  deployment id: it tags `main`, and attaches the release notes, a CycloneDX SBOM and SHA-256 checksums.
- `npm run security:check` runs the security lint, `npm audit` and the ISO/IEC 5055 CWE report locally
  (Semgrep runs in CI).

## Before you open a pull request

- [ ] `npx tsc --noEmit -p .` shows no errors
- [ ] `npm run lint` and `npm run format:check` pass
- [ ] `npm run i18n:check` shows 0 missing, and new texts have their de, hi, pt, ja, ru, ko rows in
      `public.name_translations` (12 languages, [ADR 0004](docs/adr/0004-twelve-languages.md))
- [ ] A new table, view or function used with `.from()` / `.rpc()` has its line in `scripts/db-types/`
      and `npm run db:types` was run
- [ ] `npm test` (unit tests) passes; new rules in `lib/` or `data/` get a test in `tests/unit/`
- [ ] The build passes:
      `NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npx next build`
- [ ] Database changes, if any, are files in `supabase/migrations/` ([how](supabase/README.md)) and are listed in the
      pull request description
- [ ] Nothing in the change breaks the rules of [a public repository](#this-repository-is-public)

## This repository is public

Everybody can read every branch, every old version, every pull request and every log. Never commit or write there:

- customer data: names of people, ID or tax numbers, customer or supplier codes with their terms, item lists, real customer names
  in examples
- passwords or keys, addresses of preview builds
- security risks that are still open

A data correction runs on the live database; the committed migration keeps the structure and the logic, not the rows.

## Secure coding

These rules apply to every change ([ADR 0003](docs/adr/0003-database-enforces-access.md)):

- **Access lives in the database.** A new table gets row level security and a policy in the same change; a
  new `SECURITY DEFINER` function checks the caller, sets `search_path`, and is not granted to `anon` unless
  it must be.
- **No raw HTML from data.** Do not use `dangerouslySetInnerHTML` with text that came from the database or a
  user unless it passes through DOMPurify first. Inline scripts carry the CSP nonce.
- **Secrets stay on the server.** Only `NEXT_PUBLIC_SUPABASE_URL` and the anon key may reach the browser.
  Never commit a secret; never log one.
- **Check input at the edge.** API routes check who is calling (user, role or shared secret) before
  anything else, and check the shape of the request body.
- **Handle errors.** Check the `error` of every Supabase call; never show a stack trace or SQL to a user.
- **Dependencies.** Add a package only when needed, pin it in `package-lock.json`, and keep `npm audit` at 0.
- **Fixing a weakness.** Say the root cause and how it was verified in the pull request; follow
  [SECURITY.md](SECURITY.md).

## Naming

| Thing                    | Rule                     | Example             |
| ------------------------ | ------------------------ | ------------------- |
| Folder                   | kebab-case               | `my-map`, `act-as`  |
| React component file     | PascalCase, one per file | `OrderEntry.tsx`    |
| Hook                     | `use` + PascalCase       | `useOrderImport.ts` |
| Other code file          | camelCase                | `ordersExcel.ts`    |
| Server-only file         | ends in `.server.ts`     | `queries.server.ts` |
| Interactive part of page | `<Name>Client.tsx`       | `OrdersClient.tsx`  |

## Shipping

Test site first, live only after the owner says "go live"
([ADR 0005](docs/adr/0005-test-site-then-go-live.md)).
Take the lane for each step yourself: [deploy lanes](docs/deploy-lanes.md).
