# Engineering progress

The record to continue from. Read it first, compare it with the repository, then go on with "Next task".

| Item                    | State on 23 December 2026                                                                |
| ----------------------- | ---------------------------------------------------------------------------------------- |
| Last completed phase    | Baseline and acceptance criteria                                                         |
| Current phase           | Step 1 of the [roadmap](ENGINEERING_ROADMAP.md) waits for go-live; step 2 is being built |
| Built, not live         | ENG-001 (PR 48), ENG-002 (PR 47, 49, 52), ENG-018 (PR 54)                                |
| Remaining               | ENG-003 to ENG-017, ENG-019                                                              |
| Latest verified score   | See the first lines of [ENGINEERING_SCORECARD.md](ENGINEERING_SCORECARD.md)              |
| Baseline commit         | `778ff5b`                                                                                |
| Latest test results     | All required checks of PR 47, 48, 49, 52 passed                                          |
| Blockers                | None for the code. Go-live needs the owner's "GO LIVE"                                   |
| Pending owner decisions | The table at the end of the [roadmap](ENGINEERING_ROADMAP.md)                            |
| Next task               | ENG-005, ENG-006, ENG-007 and ENG-010, each with a check in CI                           |

Order for going live: the database change of PR 48 must be live before its app deploy. PR 47 and 48 both change
`tests/db/process/concurrent.sh`; keep both parts when merging.
