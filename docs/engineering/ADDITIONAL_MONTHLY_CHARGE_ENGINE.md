# The additional charge for each month

charge = unpaid duty × rate of the month × months (`cst.fn_settlement_calc`, months by `cst.fn_months`).

```mermaid
flowchart LR
  A[Duty that is due, for one import line] --> B[First day: registration, release or due day, by the rule]
  B --> C[Months until the payment: a part counts full, by days or not]
  C --> D[Charge on what was unpaid in that time]
  D --> E[VAT on the charge]
```

| Example                                              | Charge                           |
| ---------------------------------------------------- | -------------------------------- |
| 100,000 for 12 months at 1.5 %                       | 18,000 (test 69)                 |
| and another line, 100,000 for 6 months               | 27,000 together (test 70)        |
| 1,000,000 suspended, 100,000 of it due               | 18,000, not 180,000 (test 71)    |
| Nothing due                                          | 0, and no settlement (test 72)   |
| 100,000 for 6 months, 40,000 paid, 60,000 for 6 more | 9,000 + 5,400 = 14,400 (test 74) |

- The months count from the first day of the line for each part of the duty until it is paid. A part that is paid stops counting that day; nothing is
  charged twice (test 75).
- Rate, first day and how a part of a month counts are in `cst.charge_rule`, with days and source. An older year keeps its rate (test 76).
- A new rule is used only after another person approved it. As long as no official source confirms the rule, a settlement goes to customs only with a
  written reason.
- The charge is provisional until customs assesses it. What was calculated, sent and assessed stay beside each other (test 65).
- **Source:** the full Arabic text and a full translation of Customs Law 207 of 2020 agree (articles 1, 15, 33): 1.5 % of the unpaid duty for each month
  or part of it, from the day it is due; for goods used for another purpose, from the day they entered the country.
- **Open:** nobody has compared it with the page of the Official Gazette yet. A bill before Parliament would make it 1 %, see
  [the register](REGULATORY_SOURCE_REGISTER.md).
