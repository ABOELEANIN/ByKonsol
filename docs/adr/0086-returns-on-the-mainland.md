# 0086. A return belongs to the first shipment and its lines

- Status: Accepted
- Date: 2026-12-31

## Context

FIN and LIN took goods of vendors only, FOU and LOU goods for customers only, and every line of a shipment needed an order line. So goods that a customer sent back, or that went back to a vendor, could not be shipped in the app. The owner decided
that a return takes the opposite flow, that the module of the return has to be switched on, and that returns together never bring back more than was shipped. Returns over the customs border need a declaration of their own (re-import and
re-export) and come with those modules.

## Decision

- `ops.shipment_return` says which shipment a return belongs to, and why the goods come back. A customer returns goods of an LOU with an LIN, and goods of an LIN go back to the vendor with an LOU.
- A line of a return names the line of the first shipment (`ops.shipment_line.returned_line_id`) in place of an order line. Everything that counts what was shipped of an order therefore leaves returns out without knowing them.
  `ops.fn_line_order` gives the order line for the pages that show the goods.
- What can come back is what the warehouse loaded or unloaded, less what is on other returns. A cancelled return gives its quantity back, and a return that is done counts with what really went. Two people who return the same goods wait for each other.
- Sales takes goods of a customer back, Purchasing sends goods back to a vendor, and the managers do both. These are the people who may ship the first order.
- Goods go back to a vendor only out of the lots they came in, what stands in quarantine first. Goods of a customer come back into the lots they left from. A lot whose duty was settled for the local sale takes nothing back: the goods get a new lot.
- The first unloading or loading cannot be opened again while goods of it are on a return. A return travels on a shipment of its own.

## Consequences

Goods can be returned only after the warehouse entered the loading or unloading of the first shipment, so older shipments without it have no returns in the app. The money of a return (credit note, refund) is not part of this. The sent and returned
steps of single order lines stay as they are and are not linked to a return.
