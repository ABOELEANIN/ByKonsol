# Controls on money

| Risk                                             | Control                                                                                | Kind         | Proven by                                 |
| ------------------------------------------------ | -------------------------------------------------------------------------------------- | ------------ | ----------------------------------------- |
| The same duty is claimed twice                   | what is proven less all claims, also for two people at once                            | refused      | `29_claims.sql`, `concurrent.sh`, test 48 |
| Drawback on a final import                       | the regime of the import line                                                          | refused      | tests 2 and 18                            |
| A refund without goods leaving                   | proof of departure                                                                     | refused      | tests 14 and 16                           |
| Suspended duty shown as paid or as cost          | the regime decides                                                                     | refused      | `29_claims.sql`, `32_landed.sql`          |
| VAT inside a drawback claim                      | only duty counts                                                                       | refused      | test 39                                   |
| Money received above what was approved           | open amount of the claim                                                               | refused      | `29_claims.sql`                           |
| A saving hides an excess                         | each product and import line by itself                                                 | worked out   | test 56                                   |
| The charge is counted twice after a part payment | months for each part until it is paid                                                  | worked out   | tests 74 and 75                           |
| The preparer approves                            | second person                                                                          | refused      | every process test of an approval         |
| A cost is final while the duty is unknown        | the total stays empty                                                                  | refused      | test 46                                   |
| The first cost is written over                   | adjustments stand beside it                                                            | not possible | test 83                                   |
| One entry in the books for two adjustments       | number is used once                                                                    | refused      | `52_landed_adjustments.sql`               |
| Rounding                                         | whole numbers in the browser, `numeric` in the database, the last cent goes to one lot | worked out   | test 45, `exact.test.ts`                  |
| Two currencies in one total                      | totals by currency                                                                     | not possible | `29_claims.sql` "money"                   |
| A row of history is changed                      | rows are only added                                                                    | refused      | `50_obligations.sql`                      |
| Another organization reads it                    | row level security and the checks in each function                                     | refused      | `test:tenant`, test 49                    |

```mermaid
flowchart LR
  LEDGER[Ledger of obligations] --- SETT[Settlements]
  SETT --- ADJ[Cost adjustments]
  ADJ --- BOOKS[Number in the books]
  CLAIM[Claims received] --- ADJ
  DECL[Declarations: assessed and paid] --- LEDGER
  DECL --- LCM[Landed cost]
  LCM --- ADJ
```

Test 100 compares these over all modules at the end of a full run: no lot gives more than came in, no line gives back more duty than was paid, no
settlement is paid above its assessment, and no entry in the books stands twice.
