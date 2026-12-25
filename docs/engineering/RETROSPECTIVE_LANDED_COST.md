# Landed cost after a settlement

The first landed cost is never written again. What a settlement, a new assessment or a refund changes stands beside it: page
`/customs/cost-adjustments`, tables `cst.cost_adjustment`, `_part`, `_lot`, `_event`.

```mermaid
flowchart LR
  A[Assessed settlement or refund] --> B[Amounts by kind]
  B --> C{Treatment that Finance set}
  C -- cost of the goods --> D[Added to the lots of that import line]
  C -- expense --> E[Expense of the period]
  C -- to be claimed back --> G[Receivable]
  C -- noted --> M[Only shown]
  D --> H[Divided over where the material is]
  H --> S1[Stock]
  H --> S2[In work]
  H --> S3[Products]
  H --> S4[Sold]
  H --> S5[Exported]
  H --> S6[Scrapped]
```

- 1,000,000 becomes 1,100,000 when 100,000 duty belongs to the goods (test 83). 18,000 charge and 2,520 VAT go where Finance puts them; together the
  whole payment of 120,520 (test 84).
- Material that is partly used: each place bears its share by quantity, to the cent. What was sold is not put on what is left (test 85).
- Division by hand needs a reason. An amount without a treatment stops the approval.
- A change of the assessment is a next version that holds only the difference. A reversal takes back exactly what was put where (test 87).
- One settlement is adjusted once. Without a landed cost of the lot there is nothing to adjust.

## Prepared by the app

When the assessment of customs is accepted, the app prepares the change of the landed cost by itself (`cst.fn_cost_follow`) and tells Finance and the
managers. The result stands in `cst.cost_job`.

- What cannot be prepared, for example goods without a landed cost, says why on the page and is tried again every day at 05:20.
- Prepared again it changes the same draft and never makes a second one.
- The app never approves. A person of the organization reviews and another one approves.
- The reference of the booking is what a person typed. It is no proof that the accounting program has it.
