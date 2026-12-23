# Engineering roadmap

In this order. Each task is one or more small pull requests. Details per task: [TECHNICAL_DEBT.md](TECHNICAL_DEBT.md).

| Step | Tasks                              | Why now                                                       | Criteria                          |
| ---- | ---------------------------------- | ------------------------------------------------------------- | --------------------------------- |
| 1    | ENG-001, ENG-002, ENG-003, ENG-018 | They protect data                                             | SEC-1, SEC-3 to SEC-8, BUS-3      |
| 2    | ENG-005, ENG-006, ENG-007, ENG-010 | Small, and each gets a check so that it cannot come back      | ARC-3, COD-3, COD-4, COD-8, CIC-3 |
| 3    | ENG-004, ENG-011                   | One place for queries and input checks                        | ARC-2, ARC-5                      |
| 4    | ENG-012, ENG-013                   | Proof that the business rules hold                            | BUS-2, BUS-5                      |
| 5    | ENG-008, ENG-014, ENG-009          | The largest part: take screens apart and test the parts       | COD-5 to COD-7, TST-2, TST-3      |
| 6    | ENG-015, ENG-016, ENG-019, ENG-017 | Look, recovery, the health screen and the remaining documents | TST-5, REL, DOC                   |

## Decisions that only the owner can take

| Decision                                                          | Needed for    | Cost          |
| ----------------------------------------------------------------- | ------------- | ------------- |
| Go live of each pull request that changes the app or the database | All of step 1 | None          |
| A separate staging project with its own database                  | PER-3, CIC-4  | To be asked   |
| Backups that lose at most 15 minutes                              | REL-3         | Subscription  |
| An independent security assessment                                | SEC-9         | Outside party |
| A person who tests with a screen reader and in Arabic             | TST-7         | Outside party |

Without the last four, a score of 100 is not possible, whatever the code looks like.
