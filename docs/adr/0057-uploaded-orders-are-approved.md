# 0057. An uploaded or typed order is an approved order

- Status: Accepted
- Date: 2026-12-28

## Context

[ADR 0020](0020-approvals-that-can-be-trusted.md) let an order that a person typed or uploaded wait until a second person had compared it with the ERP. The page APPROVED ORDERS stood
beside PURCHASE ORDERS and SALES ORDERS for it. The owner asked what it is for: an order is approved in the ERP before it is uploaded, so every uploaded order is an approved order.

## Decision

- An order counts as soon as it is saved, whoever saves it and however: typed, uploaded, or sent by the ERP. `ops.order_revision` keeps a version for each change of its terms, as before.
  There is no second person's check and no waiting line for it on `/approvals`.
- The page APPROVED ORDERS is gone. Its parts are tabs of PURCHASE ORDERS and SALES ORDERS: the lines with what is left, DIFFERENCES, machinery and samples, connected systems.
  The old address leads to the lines of the purchase orders.
- Everything else of ADR 0020 stays: a shipment takes goods line by line, never more than the order has left, only of the right class, only from an organization that is approved; what no
  longer fits its order is held and listed; a withdrawn or cancelled order stops its shipments.

## Consequences

- A typing mistake in an order is no longer caught by a second person here. The version of before stays readable, and a shipment that no longer fits is held.
- A new external organization still waits for its own approval, and a good needs a type, before its order can be shipped.
