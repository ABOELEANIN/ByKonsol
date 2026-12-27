# 0044. A vendor or customer creates the shipping request itself

- Status: Accepted
- Date: 2026-12-27

## Context

[ADR 0041](0041-a-shipping-request-first.md) lets Purchasing and Sales create a shipping request. The owner added the other side: the vendor may do the same as
Purchasing and the customer the same as Sales, but each sees only the orders issued to it.

## Decision

- **In its portal.** MY PORTAL offers NEW SHIPPING REQUEST when approved orders issued to the organization still have free goods. The page is the one of
  Purchasing and Sales, with the organization that issued the orders in the place of the vendor or customer.
- **Only its own orders.** `ops.fn_issuers` and `ops.fn_issued_lines` decide what is seen: open orders that name the organization, with a valid approval, and
  no prices. The tables of orders stay closed to it. A Portal Customer that is a vendor of another one also needs an approved connection. Who acts for an
  external organization sees the orders of the organization they act in only.
- **The request belongs to the organization that issued the orders.** It gets the next number there, starts there, and is marked (`shipments.asked_by_party`).
  Purchasing or Sales and the managers get a notice. Both ways write the request with `ops.fn_request_put`, so the same limits hold.
- **The Incoterm is the one of the order.** The other side cannot change what was agreed.

## Other ways looked at

- **A request that waits for a yes of the organization first.** The order is approved already, and the Logistics team plans every request before anything moves.
- **Opening the orders to external organizations by policies of the tables.** They would show prices and approvals too.

## Consequences

- In an external organization the External Admin and everybody with a department or function may ask; in a Portal Customer, Sales for purchase orders issued to it
  and Purchasing for sales orders issued to it.
- The vendor or customer follows its request, and the goods it asked for, in its portal.
