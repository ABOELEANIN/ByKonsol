# From one regime to another

Goods under temporary admission, in a zone or on a temporary import that stay in the country for good. Page `/customs/obligations`, tab RELEASES; table
`cst.regime_move`.

```mermaid
stateDiagram-v2
  [*] --> DRAFT: goods, quantity, reason
  DRAFT --> APPROVED: paper of the authority, and a second person
  APPROVED --> DONE: the new declaration for home use is released and names the goods
  DONE --> REVERSED: with a reason
  DRAFT --> WITHDRAWN
  APPROVED --> WITHDRAWN
```

- The first declaration keeps its regime, quantity and numbers. The released part leaves the custody of that lot and gets a line of its own.
- Value and rates are those of the new declaration, never copied from the first one.
- A credit (charges that customs accepts as paid before) is written on the release and lowers what is owed on the new declaration.
- Taken back, the goods are in custody again and the credit does not count.
- Not possible: from home use to drawback, or from any regime backwards.

Tests 12 and `tests/db/process/50_obligations.sql`.
