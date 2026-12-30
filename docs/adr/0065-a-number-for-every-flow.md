# 0065. STEP 4 by flow: ACID, UCRD or a number of the app

- Status: Accepted
- Date: 2026-12-29

## Context

STEP 4 (ADR 0055, 0062) was nearly the same for all four flows. The owner made it depend on the flow: a foreign inbound shipment (FIN) has an ACID number, a foreign outbound shipment (FOU) a UCRD number
(unique consignment reference document), and a local shipment (LIN, LOU) a number that the app gives. A local shipment has no gate in cut-off and no documents cut-off, and its arrival at the facility
is planned with date and hour.

## Decision

- FOU: the Logistics team fills in the UCRD number before the booking is requested, one number of 19 digits for the shipment. Without it `public.fn_booking_send` refuses the request. It is asked for
  when the goods leave Egypt. It is kept in `ops.shipment_reference` (type `UCR`), where customs reads it already; a draft declaration follows a correction.
- The app says UCRD everywhere. The stored code and the column names stay `UCR` and `ucr_no`: they are not shown, and customs files use them.
- LIN and LOU: a trigger on `public.shipments` gives the number, such as `NIL-LCND-0001`: the short name of the organization, `LCND` (Local Consignment Number Document; `LCN` until the owner renamed it on 30 December 2026) and one count for each organization. It is
  a reference of type `LCND` of the shipment. The shipments from before got theirs in the order they were made. A shipping request has none.
- `public.fn_shipment_booking` says which dates have an hour: the cut-offs of a foreign shipment, the arrival of a local one.

## Other ways looked at

- **The shipment reference as the number.** It names the mode of transport and exists already; the owner asked for a number of its own, in the place of ACID and UCRD.
- **An hour for every date.** The owner wants it for the cut-offs and for the local arrival only.

## Consequences

- A booking of an export that was requested before this change stays. REQUEST AGAIN asks for the UCRD number.
- A planned arrival at home that was entered as a day stands at midnight UTC until somebody enters the hour.
