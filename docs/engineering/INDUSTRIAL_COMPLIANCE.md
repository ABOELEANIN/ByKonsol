# Both industrial authorities

They ask different questions and are never shown as one.

|           | Industrial Development Authority (IDA)                     | Industrial Control Authority (ICA)                          |
| --------- | ---------------------------------------------------------- | ----------------------------------------------------------- |
| Asks      | What may this factory make, and what may it import for it? | How much material may one product use?                      |
| Page      | `/customs/ida`                                             | `/customs/ica`                                              |
| Layers    | internal need, submitted, approved                         | own standard, submitted, accepted, and what really happened |
| Its paper | licence, register, approval, certificate                   | decision on the figures                                     |

```mermaid
flowchart LR
  LIC[Licence and register] --> CAP[Registered capacity] --> PLAN[Planned production]
  FIG[Accepted or own figures] --> NEED
  PLAN --> NEED[Need for material] --> SUB[Submitted] --> APP[Approved by IDA]
  APP --> RES[Reserved for an order] --> SHIPPED[Shipped] --> DEC[At customs] --> USED[Used]
  LC[Local content] --> CERT[Declared, assessed, certified]
```

Parts: [IMPORT_REQUIREMENTS.md](IMPORT_REQUIREMENTS.md), [LOCAL_CONTENT_ENGINE.md](LOCAL_CONTENT_ENGINE.md),
[ICA_SUBMISSION_MANAGEMENT.md](ICA_SUBMISSION_MANAGEMENT.md), [CONSUMPTION_VARIANCE_ENGINE.md](CONSUMPTION_VARIANCE_ENGINE.md).
Capacity in use = produced / registered (test 19). Products that share a line share its time; their capacities are never added.
