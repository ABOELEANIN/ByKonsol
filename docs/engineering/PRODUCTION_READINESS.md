# Ready for work?

| Question                                             | Answer                                                                            |
| ---------------------------------------------------- | --------------------------------------------------------------------------------- |
| Do all 100 acceptance tests pass?                    | Yes, with invented data: [TEST_EVIDENCE.md](TEST_EVIDENCE.md)                     |
| Are all twelve modules live?                         | Yes; each organization switches them on                                           |
| Can a release be taken back?                         | The app in seconds; database changes only add, so the earlier app works with them |
| Is there a backup?                                   | Every night, and before each release. Up to 24 hours can be lost                  |
| Was a backup restored?                               | Yes, completely, 24 December 2026; again on the 2nd of each month                 |
| Is every rule of law confirmed?                      | **No.** 17 of 29 sources are; see [REGULATORY_RULES.md](REGULATORY_RULES.md)      |
| Did a factory or a customs broker work with it?      | **No**                                                                            |
| Did an accountant read the treatment of the amounts? | **No**; each organization sets its own                                            |
| Did an independent party check the security?         | **No**                                                                            |

**TARGET NOT YET ACHIEVED.** The app can be used to prepare, check and follow the work. Until the open sources are confirmed, amounts that stand on them
are marked as provisional and belong in no official paper without a customs specialist.

```mermaid
flowchart LR
  subgraph Existing
    GH[GitHub: checks of every pull request] --> TESTDB[Test database and test site] --> BACKUP[Backup] --> MIG[Migration on the live database] --> VERCEL[App on Vercel] --> LOOK[Errors looked at]
  end
  subgraph Proposed
    PITR[Point in time restore] -.-> MIG
    LOAD[Load test in the cloud] -.-> VERCEL
  end
```
