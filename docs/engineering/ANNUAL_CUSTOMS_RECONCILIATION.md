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

- Too much is worked out for each product and material by itself. What one product saved pays nothing for another (test 56).
- The duty is the duty of that import line for the quantity that is too much, never of the whole line.
- Regimes are treated apart: `DUTY_DUE` where duty is suspended, `OVERCLAIM` where a claim asked for too much, `INFORMATION` for home use.
- A correction is a new version; the version before stays.
- Internal state, state at customs and state at Finance are three things.
