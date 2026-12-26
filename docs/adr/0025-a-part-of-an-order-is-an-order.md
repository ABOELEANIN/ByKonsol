# 0025. A delivered part of an order in a zone is an order of its own

- Status: Accepted
- Date: 2026-12-26

## Context

An order in a free or economic zone was one batch. Its material was work in progress until the order was finished, so products that were ready early
could not be certified, exported or sold, unless a person had made one order for each part from the start.

## Decision

A part is a finished order (`cst.zone_order.part_of`) that takes its material out of the work of the first order, on one day and in one step
(`public.fn_zone_order_part`). A person confirms how much material is in the part; the app suggests the share by quantity.

## Other ways looked at

- **A list of deliveries beside the order.** The book of customs, certificates, exports, periods, the yearly figures and the trace of the material read
  finished orders. Each of them would have to learn a second kind of product, and each could forget it.
- **The material of a part worked out by the bill of material alone.** The bill is a plan. The book of customs needs what was used.

## Consequences

- Nothing that reads finished orders had to change, and nothing is counted twice: the material moves, it is not copied.
- The planned quantity of the first order stays; what the bill of material expects of it is worked out for the rest.
- An order that was delivered in parts keeps its number, because its movements name it.
- A part is corrected by opening it again, not by taking back its movements one by one.
