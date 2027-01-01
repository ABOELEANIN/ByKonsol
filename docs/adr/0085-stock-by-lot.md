# 0085. Stock is kept by lot, and one book writes the other

- Status: Accepted
- Date: 2026-12-31

## Context

Goods from an import or from production had a lot (`goods_services.lot`), but goods of a local purchase (LIN) never came into stock, and a sale in the own country (LOU) took nothing out. So the material trace, the proof of origin, the
local content and the register of the investment authority did not know the local goods. There were two stock books beside each other: the lots, and the movements (`goods_services.stock_move`), typed by hand and without lot numbers. The owner
decided that a purchase comes into stock only after the warehouse gave the GRN and the lot number, and that a company with only LOU enters an opening stock.

## Decision

- `goods_services.lot_entry` is the book of what happens to a lot at the warehouse: received, opening stock, loaded, into quarantine, usable again, left with a paper, corrected, and the local sale recorded by Customs. A line is never changed or
  deleted. A mistake gets a counter line that points to it.
- An unloaded LIN waits on the page WAREHOUSE, tab WAITS FOR GRN AND LOT NUMBER. The receipt names one or more lots for each line. They have to make what was unloaded. What is damaged goes into quarantine and is not usable.
- Loading an LOU takes the goods out of the lots, the oldest first unless the warehouse chooses others. Where the lots of the goods hold less than the line, all of them are named and the rest is loaded without a lot: a company that never
  kept stock in the app can go on working.
- Goods whose duty is not settled (temporary admission, zones, bonded) are not loaded for a local customer, nor is what was made from them, until the customs team records the local sale with the number of the declaration.
- `goods_services.lot_available` stays the one answer to what is left of a lot. The movements follow the lots by a trigger, so both books say the same. Goods with lots can only be moved between places by hand, not counted in or out.
- Opening the unloading again takes the receipt back, as long as nothing of its lots was used. Opening the loading again puts the goods back.
- The local content of a product (IDA) can be proposed from the lots in stock: one line per material, with its value and origin. A lot without a paper of the maker counts as not local. A person checks the lines and saves them.
- Unloadings from before this release stand apart in the tab UNLOADED EARLIER. A person decides for each whether the goods are still there.

## Consequences

The value of a lot comes from the purchase order and stays open without an exchange rate of that day. Goods without a code and services have no lots. Not part of this release: the investment authority register does not show the local share by
itself, the pages of the material trace do not list the local loadings, and goods imported for own use only give a warning when somebody loads them for a customer.
