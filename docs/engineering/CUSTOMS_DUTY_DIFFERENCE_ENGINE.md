# Duty on what was too much

too much = max(0, real use − accepted use), for each finished order, product, material, stage, lot and import line
duty = duty of the import line × too much / quantity of the line

| Example                                           | Result                                          |
| ------------------------------------------------- | ----------------------------------------------- |
| 2,500 kg too much, 15 of duty for each kg         | 37,500 (test 55)                                |
| 1,000 kg too much of 110,000 kg with 500,000 duty | 4,545.45                                        |
| 3,750 kg less than accepted for another product   | 0, and nothing is taken off the first (test 56) |

- **Nothing is offset.** 110 used of 100 accepted on import A and 90 of 100 on import B are 10 too much on A and nothing on B: 1,000 of duty for A,
  0 for B. What B used less is shown as "less than accepted" and pays nothing for A. Setting one off against another needs a row in
  `cst.netting_rule` whose legal source a person confirmed. There is none, so the app never does it.
- When several lots went into one order, the accepted quantity is divided over them by what was used of each.
- The difference names its import line, its orders and the version of the figures.
- Goods in the difference must have come in: never more than the quantity, and never more duty than that of the line (test 82).
- Material of a final import gives 0: its duty is paid (test 61).
