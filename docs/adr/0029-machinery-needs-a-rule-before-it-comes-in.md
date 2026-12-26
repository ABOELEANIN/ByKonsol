# 0029. Machinery, tools and samples come in only under an approved rule

- Status: Accepted
- Date: 2026-12-26

## Context

The app starts from approved purchase orders of material and approved sales orders of finished goods. Such a purchase order can also name a machine, a
mould or a sample. Those are not used up: they are followed piece by piece, their duty is suspended until they leave or stay, and they have no place in
stock, in a bill of material or in the loss that production is allowed. Calling a machine "raw material" to get it past the rules hides all of this.

## Decision

- **The class is a type of Goods & Services.** Spare parts, packaging and supplies count as material, because they are used up. `EQUIPMENT`, `TOOL` and
  `SAMPLE` are assets (`goods_services.is_asset`); a trigger keeps them out of stock and of recipes.
- **An asset on a purchase order is blocked** until `ops.order_class` has an approved rule of the organization for its class, its intended use, the
  customs regime and the day. One person writes the rule and names the decision it stands on, another approves it. The use is written on the order line
  (`ops.order_line_use`). There is no third kind of order and no way past the block.
- **After the import** each piece, or a number of equal pieces, is in `cst.machine_stay` with its serial number and guarantee;
  `cst.machine_move` holds where it was, and is never changed. It leaves with an export declaration that takes it out of its own import line, is
  released for the local market with its duty, or is disposed of with the approval of customs. A missing machine keeps its duty.

## Other ways looked at

- **A third kind of order for machinery.** It is a second way in, against the boundary of the system.
- **Machines as lots in stock.** Then they count in yield, loss and what a finished product took in.

## Consequences

- Without a rule every machine on an order stays blocked. That is meant: somebody has to decide.
- What the rules may allow is a decision of the organization with its customs adviser. The app proposes none.
