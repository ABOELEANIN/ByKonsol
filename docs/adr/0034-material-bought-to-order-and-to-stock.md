# 0034. Material is bought to order or to stock by quantity of an order line

- Status: Accepted
- Date: 2026-12-27

## Context

Material comes in two ways. Bought to order, its import declaration serves the export declaration of certain sales orders. Bought to stock, many imports
serve many exports. The app knew only stock: an export took hand-picked lots, then the nearest deadline, and could use up material that was bought for
another order.

## Decision

- **By quantity of a purchase order line.** `ops.made_for` links it to lines of sales orders. The same goods can be to order, to stock or both, also on
  one line. No row means stock, so nothing changes for whoever does not use it.
- **Kept material is refused to others.** `goods_services.take_lots` gives the exports of the sales order its material first and leaves what is kept for
  other orders alone, also while a part of the purchase order line is still on its way.
- **A shortage is shown, not filled.** Stock is used for such an order only when somebody ticks TAKE THE REST FROM STOCK.
- **What is left over stays kept** until somebody frees it, because nobody but the factory knows whether the order is finished.

## Other ways looked at

- **A mark on the whole purchase order or on the goods.** One line can be both.
- **Lots that are assigned to an order at the import.** One lot can serve several orders, and the split would have to be entered again for each shipment.

## Consequences

- The export needs its export declaration line, which names the sales order; without it an export gets stock only.
- An import that names no purchase order line is stock.
