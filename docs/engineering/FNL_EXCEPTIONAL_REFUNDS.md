# Duty back for refused goods

A final import has no drawback. There is one exception: goods that were refused for good and left the country again.

```mermaid
flowchart TD
  A[Inspection and report] --> B[Refused, supplier told] --> C[Refused for good, in quarantine]
  C --> D[Permission to return them]
  D --> E[Export declaration of these goods, released by customs]
  E --> F[Proof that they left the country]
  F --> G[Claim: share of the duty that was paid]
  C --> H[Credit, replacement, freight, stock, VAT: each apart, none of them is the refund of customs]
```

| Condition                                                  | Where it is kept                  |
| ---------------------------------------------------------- | --------------------------------- |
| The goods were refused for good, and how many              | `cst.quality_rejection`           |
| They came from an import for home use whose duty was paid  | `cst.declaration_tax.paid_amount` |
| The same goods left, no more than were refused             | `cst.return_export`               |
| Customs released the export within one year of the payment | the export declaration            |
| They really left                                           | `cst.return_departure`            |

- refund = duty paid × quantity that left / quantity of the import line (test 13: 200 of 1,000 kg and 100,000 duty give 20,000).
- A credit of the supplier alone gives nothing (test 16). The same goods are paid back once (test 17).
- The claim has the kind FNL. It is never mixed with drawback in one claim or in one total.
- The share that comes back and the months to send the goods back stand in `cst.refused_goods_rule`, by country and day. They are not read from the
  drawback schemes any more: a change there leaves this refund as it is (`55_exposures.sql`).
- Open: the source of this rule is not confirmed by a person, and the conditions of the executive regulation were not read.
