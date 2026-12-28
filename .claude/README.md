# Claude Code helpers

Reviewers and guides that Claude Code can use in this repository. They are text only: nothing here runs by itself.

| File                                      | Use it for                                                     |
| ----------------------------------------- | -------------------------------------------------------------- |
| `agents/database-reviewer`                | Review of migrations, policies, indexes and slow queries       |
| `agents/typescript-reviewer`              | Review of TypeScript changes                                   |
| `agents/react-reviewer`                   | Review of screens and components                               |
| `agents/security-reviewer`                | Review of access control and other weaknesses                  |
| `agents/silent-failure-hunter`            | Errors that are swallowed or hidden                            |
| `skills/postgres-patterns`                | Writing SQL, tables and policies                               |
| `skills/database-migrations`              | Planning a safe migration                                      |
| `skills/react-performance`                | Slow pages and re-renders                                      |
| `skills/click-path-audit`                 | Buttons that do nothing or leave a wrong state                 |
| `skills/bykonsol-release`                 | Bringing a change to the test site and live: our own routine   |
| `skills/supabase`                         | Any work with Supabase: sign-in, access rules, storage, errors |
| `skills/supabase-postgres-best-practices` | Supabase's rules for SQL, tables, policies and speed           |

## Where they come from

Copied from [Everything Claude Code](https://github.com/affaan-m/ECC) 2.2.3, commit `88e768f5966094ce7ee163d205ce61c0a566ae31`
(MIT, see `ECC-LICENSE.txt`), then shortened and given a section "ByKonsol rules come first". `react-performance` is based on
[Vercel's React best practices](https://github.com/vercel-labs/agent-skills) (MIT), the database texts on Supabase's agent skills (MIT).

`supabase` and `supabase-postgres-best-practices` are copied from [Supabase's agent skills](https://github.com/supabase/agent-skills),
commit `c9be0e931b7930f7d02126d04774d904c381e7d7` (MIT, see `SUPABASE-LICENSE.txt`). A section "ByKonsol rules come first" was added;
the changelogs, the templates for authors and the guide for sending feedback to Supabase were left out.

`bykonsol-release` is our own. When a rule for releases changes, change it there and in `docs/deploy-lanes.md` in the same pull request.

Do not run the ECC installer, plugin or automatic update in this repository. They add hooks that run commands on every step, record
sessions on the computer, and would overwrite these edited files. To take a newer version of a file, from ECC or Supabase, read it and copy it by hand.
