# What a factory needs to import

Tables `cst.ida_need`, `cst.ida_need_line`, `cst.ida_take`. Page `/customs/ida`.

| Amount              | Formula                                                                              |
| ------------------- | ------------------------------------------------------------------------------------ |
| Gross need          | planned production × gross consumption of the figures that count, through all levels |
| To buy              | gross need + wanted stock at the end − stock now − on its way                        |
| To import           | to buy − local supply that is not counted yet                                        |
| Free of an approval | approved − reserved − shipped − at customs − used                                    |

100,000 units at 1.05 kg need 105,000 kg (test 20). 100,000 approved less 75,000 used and 15,000 reserved leave 10,000 (test 21).

```mermaid
stateDiagram-v2
  [*] --> RESERVED: purchase order
  RESERVED --> SHIPPED: a part can go, the rest stays reserved
  SHIPPED --> DECLARED: names its import line
  DECLARED --> USED: only when customs released the goods
  RESERVED --> RELEASED: not needed any more
```

A quantity stands in one stage at a time, so 20,000 kg from the order to customs use the approval once (tests 22 and 23). Value and quantity both
limit it. One import line is never used on two approvals. The internal need, what was submitted and what was approved keep their own numbers, and an
acknowledgement of receipt is not an approval.
