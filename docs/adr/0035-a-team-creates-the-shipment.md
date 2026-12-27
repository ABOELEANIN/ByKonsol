# 0035. A team creates the shipment, for one vendor or customer

- Status: Accepted
- Date: 2026-12-27

## Context

Every process (FIN, FOU, LIN, LOU) begins with an order that is approved already. The approval starts nothing by itself. Until now anybody with work in the
organization could create a shipment, choose the other side in a field of its own, and mix the goods of several vendors.

## Decision

- **Step 1 is called THE TRIGGER**: a person creates the shipment. Purchasing creates FIN and LIN, Sales creates FOU and LOU. The Logistics Manager, the
  Logistics Director and the portal admins create all four. `public.fn_can_create_shipments` says who may; the functions that create or start a shipment
  ask it.
- **One vendor or one customer.** The person chooses it first and sees only its approved orders with goods that are still free. The counterparty of the
  shipment is that of its orders. A trigger on `ops.shipment_order` refuses an order of somebody else, also when it is added later.
- **Any part of the orders.** One or many orders, one or many goods, each in full or in part. ADD WHOLE ORDER takes all that is still free of an order.

## Other ways looked at

- **An approval starts the shipment.** The owner ruled it out: one order can go in many shipments and one shipment can hold many orders.
- **A rule on the screen only.** Shipments also start from web links and other functions, so the database keeps the rule.

## Consequences

- Other departments still work on their steps, and see SHIPMENTS without the button NEW SHIPMENT.
- Shipments that a connected system starts are not asked for a team, but have one vendor or customer too.
