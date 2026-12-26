# 0026. Declared goods name their source, and a hold counts for what is still here

- Status: Accepted
- Date: 2026-12-26

## Context

A declaration was tied to a shipment, and its lines to nothing. The database knew that the goods were on an approved order of that shipment, not how
many of them were declared already. A hold on an order stopped a shipment until something of it had left; after that it stopped nothing.

## Decision

Every line of a declaration says where its goods come from (`cst.declaration_source`): a line of a shipment, which stands on one line of an approved
order; a lot that was refused for good; or an import line whose duty is suspended. One line may have several sources, and one source several lines.

- The sources give exactly the declared quantity, in the unit of the order. A conversion comes from Goods & Services, never from a guess.
- What counts as declared (`filed`) never exceeds the source, over all declarations. This is checked when the change is saved for good, with a lock on
  the source, so two people cannot both take the last quantity.
- A filed quantity gets smaller only with the number of a decision of customs, asked for by one person and confirmed by another
  (`cst.declaration_correction`). Nothing filed is deleted.
- The app fills in a source by itself only when one line fits. Otherwise a person chooses.
- A save carries a key. The same key with the same content is one save; with other content it is refused.

A hold counts for what is still here (`ops.fn_lines_free`): what left while the order was valid goes on, the rest waits. Goods that left all the same are
an incident (`ops.movement_incident`). Another person settles it, and it gives no right to declare, claim or close anything.

## Other ways looked at

- **A sum per goods code and shipment.** Two order lines of the same goods, a split shipment or a consolidated declaration make it wrong.
- **Choosing the oldest line when several fit.** The number looks right and the link is invented.
- **Freeing the quantity when a declaration is cancelled in the app.** Customs still has it.

## Consequences

- Declarations from before are linked where one line fits and listed where none or several do (`cst.declaration_line_before`, page DIFFERENCES). A date in
  the past makes no declaration one of them.
- A sale order is not needed for goods that go back, but the case of their refusal is.
- Reports may read the way of the goods in both directions with `public.fn_goods_chain`.
