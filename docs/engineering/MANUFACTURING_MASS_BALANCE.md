# Mass balance

`public.fn_ica_balance`, by order, batch, product, factory, stage, material, lot, regime, declaration or month.

> opening + issued + added = in the product + returned + scrap + waste + loss + by-product + other + closing + **not explained**

```mermaid
flowchart LR
  A[1,000 kg issued] --> P[900 kg in the product]
  A --> S[50 kg scrap]
  A --> W[30 kg waste]
  A --> L[20 kg loss]
  A --> U[0 kg not explained]
```

- What is in the product comes from the net quantity of the figures. Without figures the balance stays open and says so.
- What is left over is **named** as not explained. It is never booked as a loss by itself (test 28: 1,000 in and 980 explained leave 20).
- Scrap has its own balance: 100 kg less 40 used again and 30 sold leave 30 (test 30). Scrap that leaves needs a paper.
- A movement is never changed. A second row takes it back with a reason.
