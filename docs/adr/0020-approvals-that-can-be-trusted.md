# 0020. An approval counts when the ERP sent it or a second person checked it

- Status: Accepted. The second look at a recorded approval is gone: [ADR 0055](0055-uploaded-orders-are-approved.md)
- Date: 2026-12-26

## Context

[ADR 0019](0019-starts-from-approved-orders.md) made every shipment start from an approved order. Three gaps were left. An approval typed here was
believed without a look at the ERP. A shipment named an order, not the goods and quantities, so a good order could carry goods that were never
approved. And nothing said what happens when the ERP changes, withdraws or cancels an order whose goods are already moving.

## Decision

**Where an approval comes from.** Every approved state of an order is a version in `ops.order_revision`, which can only be added to. It comes from an
ERP that sends it to `POST /api/orders/approved` with the key of its connection (`ops.order_source`), or a person records it. A recorded approval
waits on `/approvals` until another person has compared it with the ERP and written down what they compared (`ops.order_check`). A new quantity,
price, currency, supplier or customer needs a new approval.

```mermaid
stateDiagram-v2
  [*] --> WAITING: a person records the approval
  [*] --> TRUSTED: the connected ERP sends it
  WAITING --> TRUSTED: a second person compared it
  WAITING --> REFUSED: it is not what the ERP says
  TRUSTED --> WAITING: the terms change
  TRUSTED --> WITHDRAWN: the ERP takes it back
  WITHDRAWN --> TRUSTED: a higher version arrives
```

**What may move.** Goods are put on a shipment line by line (`ops.shipment_line`), checked by one function for purchase and sales orders. A line may
move when its order is open and trusted, the organization on it is approved, the goods are of the right class (materials in, finished goods out) and
the approved quantity is not used up. What is left is counted from what was picked, packed, sent, delivered and returned, one movement at a time
(`ops.shipment_line_event`, add only).

**What happens afterwards.** A shipment that no longer fits its orders is on hold: no further step, no declaration. Goods that left all the same are
written down as such. Both are listed under DIFFERENCES on `/orders/approved` until a person has settled them. Nothing is undone by the program.

## Consequences

- An ERP connection saves the second look at every order. Without one, orders need two people.
- The message has a number of its own: sent twice it changes nothing, and an older version never replaces a newer one. What was refused is kept with
  the reason in the list of messages.
- Goods need a class on GOODS & SERVICES before they can move. Goods of the class UNSORTED may get one at any time.
- Shipments that ran before release 36 go on (`ops.order_control` holds the first day); declarations of goods are checked from that day.
- A connection is one key for each organization and system. The ERP has to be able to call a web address; there is no ready-made connector for
  a certain ERP, and no such connection was tried with a customer's ERP yet.
