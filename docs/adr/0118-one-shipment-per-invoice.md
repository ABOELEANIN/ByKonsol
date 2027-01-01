# 0118. An invoice or a claim request of a service provider is for one shipment

- Status: Accepted
- Date: 2027-01-01

## Context

A service provider could put the jobs of several shipments of a customer on one invoice ([ADR 0079](0079-provider-portals.md)) or one claim request ([ADR 0108](0108-claim-requests-for-tariff-charges.md)). Then a dispute, a payment or a cost in the landed cost of one shipment holds up the others. The owner decided that a single invoice or claim request is for a single shipment.

## Decision

- `ops.provider_invoice.shipment_id` names the one shipment. It is required, and a trigger refuses a line of a job of another shipment, whoever writes it.
- A paper holds as many services or payment receipts of its shipment as needed, also of several jobs of the same provider.
- A shipment can have any number of invoices and claim requests, also several of each from the same provider. Only the same payment receipt is not claimed twice.
- The form asks for the shipment after the customer and offers only its jobs and receipts. Opened from a job, the shipment is chosen already. Another shipment empties the lines.
- Papers that covered several shipments were divided. The first shipment kept the paper and its number, each other one got a paper with the next number, the same days, state and decision. Payments fill the papers one after the other, so the sums of amounts and payments stayed the same.

## Other ways looked at

- **Only the form refuses a second shipment.** Then a sample script or an older form still writes one.
- **Leave the older papers as they were.** Then lists and reports have to know two kinds for ever.

## Consequences

- This is about the invoice of the service provider for its work. A commercial invoice of goods is another paper and did not change.
- A cost that was in the landed cost before the division still names the number of the first paper, because the landed cost is never changed afterwards. Its link to the payment receipt is right.
