# 0062. STEP 4 runs from the ACID number to the approved drafts

- Status: Accepted
- Date: 2026-12-29

## Context

STEP 4, THE JOURNEY (ADR 0055) ended when the service provider confirmed the booking. The owner continued it: the Logistics team fills in the ACID number before the booking is requested. The request
says which bill the service provider has to make, a master or a house bill, its type, the number of originals and of copies, for the whole shipment or for each shipper or consignee. The service
provider answers with the booking confirmation number and the expected loading date, of each shipper if there are several. It keeps the steps up to date until the goods are on board, and sends the drafts
of the bills. When they are approved, STEP 5 begins.

## Decision

- The ACID number is asked for where the law asks for it: goods from another country into Egypt, one number for each shipper (one for all of them is possible in OCNS, [ADR 0136](0136-one-acid-for-several-shippers.md)). It is kept in `cst.acid`, where customs reads it. Without it
  `public.fn_booking_send` refuses the request.
- `ops.booking_bill` holds the bills a booking asks for: one row without an organization for the whole shipment, or one row for each shipper or consignee. Sea freight has a bill of lading, air freight
  an air waybill; a courier, a truck and transport at home have none.
- The confirmation number is a column of `ops.booking`, the loading dates of several shippers are in `ops.booking_loading`.
- The steps until the goods are loaded are events in `ops.milestone`, like every other date of a shipment. Which steps there are follows from the mode of transport. They follow each other in time.
- A draft is a file in the bucket `documents`, in the folder of the organization that sent it. The other side reads it through a policy that asks `public.fn_draft_open`. The Logistics team approves it or
  sends it back with a reason; a new draft takes its place.
- STEP 4 is finished when every step is done and every draft is approved. Nothing is stored for that.
- The card with the type of the bill of lading of STEP 3 is gone: the bill is asked for with the booking.

## Other ways looked at

- **An ACID number for every shipment.** An export has a UCR number and transport at home has neither.
- **A process template with these steps.** The owner had the old templates deleted; the steps belong to the booking.
- **Drafts as e-mail attachments.** Nobody could see which draft was approved.

## Consequences

- "Loaded on the vessel" does not set the actual departure: the Logistics team enters that one.
- A booking that was requested before this change has no bill. REQUEST AGAIN asks for it.
- The Logistics team can enter an answer, a step or a draft that came by phone or by e-mail.
