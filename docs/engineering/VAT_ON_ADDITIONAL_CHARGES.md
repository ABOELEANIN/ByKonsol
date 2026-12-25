# VAT on the additional charge

VAT = charge × rate. It is an amount of its own, never part of the duty, of the charge or of the VAT on the goods.

| Example                     | VAT                  | Together                                            |
| --------------------------- | -------------------- | --------------------------------------------------- |
| Charge of 18,000 at 14 %    | 2,520                | 20,520; with 100,000 duty 120,520 (tests 77 and 78) |
| Charges of 18,000 and 9,000 | 2,520 + 1,260        | with 200,000 duty 230,780 (test 79)                 |
| Another rate                | changes the VAT only | the charge and the months stay (test 80)            |
| Rate of 0                   | 0                    | the charge stays (test 81)                          |

```mermaid
flowchart TD
  A{Rate in the charge rule?} -- yes --> R[That rate]
  A -- no --> B{VAT rate on the import line?}
  B -- yes --> L[The rate customs used there]
  B -- no --> N[Unknown: the VAT stays empty and the settlement cannot be approved]
```

Whether this VAT can be deducted is a decision of Finance (`cst.obligation_treatment`). No source on VAT for this charge was read.
