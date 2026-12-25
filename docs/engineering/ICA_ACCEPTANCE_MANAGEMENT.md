# Figures the authority accepted

Layer `ACCEPTED` of `cst.norm`. It counts for customs and for the yearly reconciliation; the own standard does not.

- It needs the number, the day and the file of the decision, and a second person (test 59). An answer by telephone is no acceptance.
- It has its days, and for a factory its site. The figure of the day an order was finished counts, not the newest one (tests 32 and 58:
  60,000 × 1.05 + 40,000 × 1.08 = 106,200 kg).
- A new version ends the one before. What was reported with the old one keeps its numbers.
- How each kind of loss is treated is kept twice in `cst.loss_treatment`: as the organization sees it and as the authority accepted it, the second
  only with a paper.

```mermaid
flowchart LR
  A[Submission] --> B[Decision with number, day and file] --> C[Accepted figures, by kind of loss]
  C --> D{Same as submitted?}
  D -- yes --> E[Counts from its first day]
  D -- no --> F[Counts too, and a disagreement is opened]
```
