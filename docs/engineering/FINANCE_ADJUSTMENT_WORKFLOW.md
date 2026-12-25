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
  POSTED --> RECONCILED: the books, read in, show the same entry and amount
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
- The entry itself is made in the accounting program. The app writes nothing there.
- READ IN THE BOOKS (tab IN THE BOOKS, `public.fn_books_import`): Finance exports the entries of the program as CSV or Excel and reads the file in.
  `cst.books_file` keeps who read what, `cst.books_entry` the entries. The same file or entry counts once. Neither is changed or deleted.
- A typed number is no evidence. RECONCILED is refused until an entry with that number, the same amount and the same currency was read in.
- Who is told: the person of Finance, or the managers when there is none. The notice (`cst.finance_notice`) is kept with each try and its error. After
  2 days without an answer it is sent again, at most twice, then the managers are told (`cst.fn_finance_follow`, daily at 05:35).
- Approved amounts are not changed. A reversal goes through the same steps.
- An answer of Finance that is late is among the last days that are told.
