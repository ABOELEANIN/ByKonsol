# 0117. Own statuses on My MAP, stock of a FIN without Customs, and the money of a return

- Status: Accepted
- Date: 2027-01-01
- Changes: [0085](0085-stock-by-lot.md), [0086](0086-returns-on-the-mainland.md), [0096](0096-eight-statuses-of-a-shipment.md)

## Context

An own logistics status showed on the page of a shipment and not on My MAP. Goods of a FIN came into stock only from a customs declaration, so an organization without the Customs module had no stock of what it imports. A return moved the goods and nobody could write down the credit note or the refund.

## Decision

- `public.fn_my_map` gives each real shipment its own status beside the status of the app. The lists, the card and the search show it. The place on the map, the buttons and the counts keep the eight statuses, because they mean the same for every organization. In the replay the own status shows only while the shipment has its status of today.
- `goods_services.fn_receipt_by_grn` is the one place that says who brings goods into stock. LIN: the warehouse with a GRN. FIN: the declaration, unless Customs is switched off for the organization and the shipment has no declaration.
- The same goods never come in twice. A declaration line whose goods have a GRN of the same shipment makes no lot, also when Customs is switched on later.
- A lot of such a FIN has no proven origin and no customs papers, so nothing counts it as local material.
- `ops.return_note` holds the credit and debit notes of a return: number, day, amount, currency, and when it was paid or set off against another invoice. A note is not changed. A wrong one is removed with a reason and entered again.
- The value beside the notes is the quantity of the return at the price of the first order. When the notes say more, the app warns and stops nothing, because freight or a fee can be on a note.
- The cost team, the managers and the people who may create the return enter the notes.

## Consequences

The app writes down what was agreed and paid. It pays nothing and posts nothing into the accounts. FIN shipments that were unloaded before this change stand under "unloaded earlier" and do not count as open work.
