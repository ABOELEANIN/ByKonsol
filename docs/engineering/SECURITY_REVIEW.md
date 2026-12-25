# Security of the customs modules

What is checked in public. Findings and open risks are in the private register, not in this repository.

| Control                                                  | How                                                                                                              | Checked by                                         |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| An organization sees only its own rows                   | row level security on every `cst` table; functions take the organization from the session, never from the caller | `npm run test:tenant`, every pull request          |
| Only managers work with customs                          | a restrictive policy and a check in each function                                                                | `npm run test:roles`                               |
| A module that is off for a person is off in the database | `public.fn_need_module` first in each function                                                                   | `45_user_modules.sql`                              |
| Papers                                                   | private storage, folder of the organization and record, no delete once listed                                    | `41_claim_papers.sql`, `48_industrial_control.sql` |
| History                                                  | audit trigger on every table; ledgers refuse update, delete and truncate                                         | `50_obligations.sql`, matrix                       |
| Nothing for visitors                                     | rights taken from `public` and `anon` on every function                                                          | `test:roles`                                       |
| Input                                                    | types, limits and code lists in the database; no text is run as SQL                                              | matrix "wrong input"                               |
| Secrets                                                  | none in the repository                                                                                           | gitleaks and the scanners, every pull request      |

Not done: an assessment by an independent party (SEC-9 in [ENGINEERING_SCORECARD.md](ENGINEERING_SCORECARD.md)), and items of the private register are
open (SEC-8). Both count as not passed in the scores.
