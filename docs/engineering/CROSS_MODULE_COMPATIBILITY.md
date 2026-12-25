# Which modules may use the same goods

```mermaid
flowchart LR
  X[One released export] --> OR[Origin]
  X --> Q[Qualified zone]
  X --> S[Export support]
  X --> D[Drawback, only from drawback lots]
  X --> T[Discharge, only from lots with suspended duty]
  X --> C[Landed cost]
```

1. **The goods decide.** Each lot has one regime. An export of three lots gives money back for one, discharges another and does nothing for the third
   (test 11).
2. **The export can support several papers.** Goods of home use have no drawback, and can still have origin, support and a zone entry, each by its own
   rules (test 51).
3. **The law can forbid a pair.** `cst.regime_pair` has one answer for each two modules. An answer in law needs its source; without one it stays "has
   to be checked", and the app names every export that is used more than once.
4. **When two exclude each other** the database refuses whichever comes second.

Never twice, whatever the list says: a quantity of a lot, the duty of an import line in claims, the value of an export line in one programme, an
invoice in one period of a zone, a settlement in the landed cost.
