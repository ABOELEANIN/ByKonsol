# Acceptance by users: the plan

**State: prepared, not carried out.** No organization has given records yet, and nobody has accepted anything. The invented records of the kit only
show how a form is filled in; a good result with them is a test, not an acceptance.

## What is needed

| Records                                   | Number     | From                        |
| ----------------------------------------- | ---------- | --------------------------- |
| Approved purchase orders for material     | 20         | Purchasing                  |
| Approved sales orders for finished goods  | 20         | Sales                       |
| Imports: FNL, DRW, TAD                    | 10 of each | Customs                     |
| Imports: FZN, EZN                         | 5 of each  | Customs                     |
| Machinery let in for a time (TMP)         | 3 or more  | Customs, the factory        |
| Factory orders with both sets of figures  | 20         | The factory, quality        |
| Industrial approvals, guarantees, support | 5 of each  | Industrial affairs, Finance |
| Entries in the books                      | 10         | Finance                     |

Every group holds high amounts, disputed, amended, partly delivered and closed cases. Names, tax numbers and prices that say who somebody is are
replaced before the records leave the organization. Real records never go into the repository.

## How it goes

1. `node scripts/uat-kit.mjs <folder>` writes the empty forms and the invented examples.
2. **Finance, Customs and Operations write down the figures they expect, before they see the app**, from their own books and papers. Whoever worked a
   figure out signs it with the day (`expected.csv`). The figures of the app are never copied into this form.
3. The records are entered on the test site, each by the person whose work it is, in one organization made for the acceptance.
4. The figures of the app go into `actual.csv`, from the downloads of its reports.
5. `node scripts/uat-kit.mjs --compare expected.csv actual.csv variances.csv` compares each case by line, figure, period and currency. It says `SAME`,
   `SAME, NOT SIGNED`, `DIFFERENT` or `MISSING`; a cent is a difference.
6. For every difference the cause is written down (record, expectation, rule or app), then the correction, the day it was run again, and who accepted it.
7. It is accepted when every line is `SAME` or its difference is explained and signed by the department it belongs to.

## Who signs

| Department          | Accepts                                                                          |
| ------------------- | -------------------------------------------------------------------------------- |
| Finance             | Landed cost before and after, entries, exchange differences, guarantees, support |
| Customs             | Quantities declared, regimes, returns, the yearly report and the settlement      |
| Factory and quality | Consumption, both sets of figures, batches and machinery                         |
| Operations          | Orders, shipments, holds, proofs of delivery                                     |

Their names stand on the signed paper, not in this repository. What is still open is counted as open in
[FUNCTIONAL_SCORECARD.md](FUNCTIONAL_SCORECARD.md) (F-13.4) and listed in [EXTERNAL_APPROVALS.md](EXTERNAL_APPROVALS.md).
