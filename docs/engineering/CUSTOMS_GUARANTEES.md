# Guarantees

Page `/customs/claims`, tab GUARANTEES; cover for each declaration on `/customs/obligations`. Tables `cst.guarantee`,
`cst.guarantee_move`.

```mermaid
stateDiagram-v2
  [*] --> Free: bank, insurance, cash, corporate, letter, other
  Free --> InUse: USE for a declaration
  InUse --> Free: RELEASE with the reference of customs
  InUse --> InUse: EXTEND, AMEND, CLAIM
  InUse --> Ended: REPLACE moves what is in use to the next guarantee
  Free --> Ended: CANCEL
  Free --> Ended: last day passed
  InUse --> Ended: last day passed, still counted as in use
```

- free = amount − uses + releases, in the currency of the guarantee (test 6: 1,000,000 − 400,000 − 350,000 = 250,000).
- open = needed − covered (test 7: 500,000 − 350,000 = 150,000). A guarantee after its last day covers nothing.
- Production and export free nothing. Only a paper of customs does.
- A move is taken back by an opposite one, never below what was released for it.
- For whom it is given, what the bank takes for it and when to renew it are kept. The last day and the day of renewal are told before they come.
- What it covers (duty, VAT, other taxes, additional charge) is said on the guarantee. A use names its part, and an open obligation counts only cover of its own part.
- CLAIM: customs took money from it. The amount is smaller from then on, and what was covered by that money is no longer covered.
- AMEND: the bank changed the amount. It can't go below what is in use.
- REPLACE: what is in use goes to the new guarantee in one step, so a declaration is never without cover in between. Two people who replace at once
  get one replacement (tests/db/concurrent.sh).
- CANCEL: only when nothing is in use. Every step needs the paper that says so.
- Test: tests/db/process/57_guarantees_finance_support.sql.
