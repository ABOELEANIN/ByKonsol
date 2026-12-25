# What was used against what was expected

`cst.fn_norm_compare`, shown on `/customs/ica` for any days. Real use comes from the orders of the factory and is never corrected to fit a figure.

| Name                 | Formula                                                   | Who looks at it                    |
| -------------------- | --------------------------------------------------------- | ---------------------------------- |
| Operational variance | real − own standard                                       | the factory                        |
| Settlement variance  | real − accepted, only lots with suspended duty or a claim | customs                            |
| Submission variance  | submitted − own standard                                  | the organization                   |
| Acceptance variance  | submitted − accepted                                      | the organization and the authority |

```mermaid
flowchart LR
  O[Finished orders] --> R[Real use by lot]
  O --> S[Produced × own figure]
  O --> A[Produced × accepted figure of the finishing day]
  R --> OV[Operational variance]
  S --> OV
  R --> SV[Settlement variance]
  A --> SV
  SV --> Y[Yearly report by import line]
```

Example (test 54): 100,000 pieces, 1.08 own, 1.05 accepted, 107,500 kg really used. That is 500 kg under the own figures and 2,500 kg over the
accepted ones, both true at once. Material of a final import has no settlement variance: its duty is paid (test 61).
A product without accepted figures gets no number. It is named.
