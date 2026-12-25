# What is owed to customs

Page `/customs/obligations`. Table `cst.obligation_move`: every change of one kind of charge on one import line. Rows are only added.

```mermaid
stateDiagram-v2
  [*] --> DRAFT: written down with its paper
  DRAFT --> APPROVED: a second person
  DRAFT --> REFUSED: with a reason
  APPROVED --> [*]
  note right of APPROVED
    counts from now on, and is never changed;
    a mistake gets a REVERSAL, which waits for a second person too
  end note
```

| Kind of charge                                                                                    | Kinds of change                                                                                   |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| duty, VAT, additional duty, monthly charge, VAT on the monthly charge, other duty, other tax, fee | increase, reduction, exemption, payment, deferral, dispute, end of a dispute, discharge, reversal |

For each line and kind (`cst.fn_obligations`):

- **outstanding** = assessed + increases − reductions − exemptions − paid − discharged
- **payable** = outstanding − suspended − deferred, never below 0. What is in dispute has a column of its own and is not taken off
- What was paid and then came back is shown as refunded. It does not make the obligation open again.

A guarantee covers an obligation, it does not lower it: `cst.fn_obligation_cover` shows needed, covered and open beside each other.

How a charge is treated (cost of the goods, expense, to be claimed back, only noted) and whether it comes back is set by Finance in
`cst.obligation_treatment`, for all regimes or for one, from a day on. Nothing is preset, and until it is set the app says nothing about it.
