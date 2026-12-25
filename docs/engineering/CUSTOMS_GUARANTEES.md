# Guarantees

Page `/customs/claims`, tab GUARANTEES; cover for each declaration on `/customs/obligations`. Tables `cst.guarantee`, `cst.guarantee_move`.

```mermaid
stateDiagram-v2
  [*] --> Free: bank, insurance, cash, corporate, other
  Free --> InUse: USE for a declaration
  InUse --> Free: RELEASE with the reference of customs
  InUse --> InUse: EXTEND moves the last day
  Free --> Ended: last day passed
  InUse --> Ended: last day passed, still counted as in use
```

- free = amount − uses + releases, in the currency of the guarantee (test 6: 1,000,000 − 400,000 − 350,000 = 250,000).
- open = needed − covered (test 7: 500,000 − 350,000 = 150,000). A guarantee after its last day covers nothing.
- Production and export free nothing. Only a paper of customs does.
- A move is taken back by an opposite one, never below what was released for it.
- For whom it is given, what the bank takes for it and when to renew it are kept. The last day and the day of renewal are told before they come.
