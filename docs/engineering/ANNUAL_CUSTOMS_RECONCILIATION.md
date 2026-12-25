# The yearly reconciliation

Pages `/customs/yearly` (years and report) and `/customs/settlements`. It covers temporary admission, drawback, free and economic zones.

```mermaid
flowchart TD
  Y[Fiscal year with its periods] --> R[Real use of finished orders, by import line]
  N[Accepted figures of each finishing day] --> R
  R --> L[Line: imported, used, accepted, too much, duty of that part]
  L --> V[Version 1 of the report, kept as it was that day]
  V --> S1[Five reviews: investigation, production, inventory, evidence, customs and Finance]
  S1 --> AP[Approval by a person who did not prepare it]
  AP --> C[Sent, acknowledged, examined, assessed]
  C --> ST[Settlement for each line that is due]
  ST --> CL[Closed only with the paper of customs]
```

- Too much is worked out for each finished order and import line by itself. What one order, product or import saved pays nothing for another
  (test 56, `55_exposures.sql`).
- The duty is the duty of that import line for the quantity that is too much, never of the whole line.
- Regimes are treated apart: `DUTY_DUE` where duty is suspended, `OVERCLAIM` where a claim asked for too much, `INFORMATION` for home use.
- A correction is a new version; the version before stays.
- Internal state, state at customs and state at Finance are three things.

## The ledger of differences

Every difference of a report gets a number and a row of its own in `cst.exposure`, and keeps it over all versions of the report.

```mermaid
stateDiagram-v2
  [*] --> OPEN: found by a report
  OPEN --> IN_WORK: a settlement or an answer waits
  IN_WORK --> OPEN: withdrawn, refused or taken back
  IN_WORK --> DONE: customs closed the settlement, or a second person approved the answer
  OPEN --> GONE: not in the newest report any more
```

- What the report lacks (use without an explanation, no lot, no declaration, no duty, no accepted figures) stands there too and needs an answer.
- `cst.exposure_event` keeps every version with its quantity and duty and is never changed.
- `cst.settlement_exposure` says which settlement settles which part of which difference. A trigger refuses more than the difference.
- An answer without a payment (`cst.exposure_answer`) needs the paper of the authority and a second person.
- `cst.yearly_order` names the finished orders behind each line, with the accepted figures of that day.
