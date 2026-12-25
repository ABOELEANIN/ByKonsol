# Claude Code helpers

Reviewers and guides that Claude Code can use in this repository. They are text only: nothing here runs by itself.

| File                           | Use it for                                               |
| ------------------------------ | -------------------------------------------------------- |
| `agents/database-reviewer`     | Review of migrations, policies, indexes and slow queries |
| `agents/typescript-reviewer`   | Review of TypeScript changes                             |
| `agents/react-reviewer`        | Review of screens and components                         |
| `agents/security-reviewer`     | Review of access control and other weaknesses            |
| `agents/silent-failure-hunter` | Errors that are swallowed or hidden                      |
| `skills/postgres-patterns`     | Writing SQL, tables and policies                         |
| `skills/database-migrations`   | Planning a safe migration                                |
| `skills/react-performance`     | Slow pages and re-renders                                |
| `skills/click-path-audit`      | Buttons that do nothing or leave a wrong state           |

## Where they come from

Copied from [Everything Claude Code](https://github.com/affaan-m/ECC) 2.2.3, commit `88e768f5966094ce7ee163d205ce61c0a566ae31`
(MIT, see `ECC-LICENSE.txt`), then shortened and given a section "ByKonsol rules come first". `react-performance` is based on
[Vercel's React best practices](https://github.com/vercel-labs/agent-skills) (MIT), the database texts on Supabase's agent skills (MIT).

Do not run the ECC installer, plugin or automatic update in this repository. They add hooks that run commands on every step, record
sessions on the computer, and would overwrite these edited files. To take a newer version of a file, read it and copy it by hand.
