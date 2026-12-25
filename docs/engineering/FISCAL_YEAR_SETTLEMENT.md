# Fiscal years and settlements

## A year

A year can start on any day (test 64: 1 July to 30 June). It has twelve accounting periods, periods for customs, and adjustment periods.

- A period that is over can be closed. After that no movement of production can be dated in it, unless an adjustment period for these days is open.
- A closed year is not reported again. Opening it needs a reason, and who did it stays in the history (test 67).
- A year closes only when nothing is left of this list, which the page shows with its numbers: open periods, no report or one that is older than the
  books, steps, settlements that are open or unpaid, differences and gaps without an answer, guarantees that were not adjusted, custody that was not
  counted, landed cost that Finance has not booked.
- Last days of customs stay where they are, whatever the year says.

## A settlement

```mermaid
stateDiagram-v2
  state "Inside" as I {
    [*] --> DRAFT
    DRAFT --> REVIEWED
    REVIEWED --> APPROVED: second person
    REVIEWED --> DRAFT
    DRAFT --> WITHDRAWN
  }
  state "At customs" as C {
    [*] --> NOT_SENT
    NOT_SENT --> SUBMITTED
    SUBMITTED --> ASSESSED
    ASSESSED --> ACCEPTED
    ASSESSED --> DISPUTED
    DISPUTED --> ASSESSED
    ACCEPTED --> CLOSED: with the paper of customs
  }
  I --> C
```

Payment and Finance have states of their own. A settlement holds up to five amounts that are never joined: duty, additional charge, VAT on it, other
duty, other VAT. Each exists as calculated, sent and assessed.

- 100,000 calculated and 85,000 assessed stay, 15,000 apart (test 65). 85,000 less 60,000 paid leave 25,000 (test 66).
- Accepted amounts enter the ledger of obligations once; a new assessment adds only the difference (test 75).
- The yearly report proposes what is not settled, and never the same part of a difference twice (test 62).
- The amounts of a settlement from a report are taken from its differences. Nobody types them, and other amounts are refused.
- The day of registration of an import cannot be changed once a difference or a settlement counts from it.
