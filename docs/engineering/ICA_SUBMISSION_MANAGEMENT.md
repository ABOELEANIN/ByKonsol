# Figures sent to the Industrial Control Authority

A submission is a layer of its own in `cst.norm` (`SUBMITTED`). It starts from an approved own standard and never changes it.

```mermaid
stateDiagram-v2
  state "Own standard" as S {
    [*] --> DRAFT
    DRAFT --> APPROVED: second person
    APPROVED --> REPLACED: new version
  }
  state "Submission" as B {
    [*] --> D2
    D2: DRAFT
    D2 --> SENT: application number and day
    SENT --> ANSWERED: accepted figures with their document
    SENT --> REFUSED: with the reason
    SENT --> WITHDRAWN
  }
  S --> B: copied, both stay
```

A line has the net quantity, the gross quantity and its losses by kind. Losses are a share of the net or of the gross quantity, or follow from the
yields of the stages:

| Way                         | Formula                     | Example                                         |
| --------------------------- | --------------------------- | ----------------------------------------------- |
| Share of the net quantity   | net × (1 + loss)            | 1,000 kg and 5 % need 1,050 kg (test 24)        |
| Share of the gross quantity | net / (1 − loss)            | 1,000 kg and 5 % need 1,052.631579 kg (test 25) |
| Stages                      | net / (yield 1 × yield 2 …) | 95 % and 90 % give 85.5 % (test 29)             |

After it is sent, only the state changes. A change of figures is a new version.
