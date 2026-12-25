# When the authority accepts other figures

Table `cst.norm_dispute`, one row for each material; `cst.norm_dispute_event` keeps each step.

Differences that are found by themselves: lower or higher consumption, another yield, another loss, a refused kind of loss, a kind that was put
elsewhere, a refused or an added material. They describe **one** difference and are never added up. 3 and 2 % against 4 and 1 % have the same total and
are still a difference (test 57).

```mermaid
stateDiagram-v2
  [*] --> OPEN
  OPEN --> OBJECTED
  OBJECTED --> RESUBMITTED
  OBJECTED --> APPEALED
  RESUBMITTED --> REVISED
  APPEALED --> REVISED
  REVISED --> CLOSED
  OPEN --> CLOSED: the figure is taken as it is
  CLOSED --> OPEN: again, with a reason
```

Until it is closed the accepted figure counts for customs, and the own standard for the factory. The page `/customs/ica` shows own, submitted, accepted
and real side by side: 1.08 of the organization and 1.05 of the authority stay, 0.03 apart (test 53).
