# Finance and an adjustment

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> REVIEWED: the amounts are taken from the settlement
  REVIEWED --> DRAFT: sent back
  REVIEWED --> APPROVED: second person, every amount has a treatment
  APPROVED --> NOTIFIED: the person of Finance opened it, or the number of the letter
  NOTIFIED --> ACKNOWLEDGED: by Finance
  ACKNOWLEDGED --> TREATED
  TREATED --> POSTED: number of the entry in the books
  POSTED --> RECONCILED
  RECONCILED --> CLOSED
  NOTIFIED --> DISPUTED
  ACKNOWLEDGED --> DISPUTED
  TREATED --> DISPUTED
  DISPUTED --> ACKNOWLEDGED
  DRAFT --> WITHDRAWN
  REVIEWED --> WITHDRAWN
```

- One adjustment for one settlement, so Finance is asked once (test 86).
- "Informed" needs evidence: Finance opened it here, or a letter has a number. Nobody else can confirm it for Finance.
- The number of an entry in the books belongs to one adjustment.
- The entry itself is made in the accounting program. The app writes nothing there; a connection is proposed, not built.
- Approved amounts are not changed. A reversal goes through the same steps.
- An answer of Finance that is late is among the last days that are told.
