# 0079. Logistics service providers have a portal of their own

- Status: Accepted
- Date: 2026-12-30

## Context

A freight forwarder, a trucker or a customs broker could sign in and answer a tender or a booking, nothing more. The owner asked for good portals in which each of the three handles its own operations and its invoicing. The app starts only from approved orders, so a service provider cannot make up shipments of its own.

## Decision

- A job (`ops.provider_job`) is the work that one service provider has on one shipment: the main transport, the trucking or the customs clearance. It comes by itself when a Portal Customer chooses the organization. The main transport is awarded already; trucking and clearance are given on the shipment, card SERVICE PROVIDERS, and are accepted or refused.
- What an organization is follows its categories (`ops.organization_category`): FFWD, TRKR, BRKR. It sees the portal of each, and only its own jobs.
- A forwarder and a broker report steps with their moment and paper number (`ops.provider_job_event`); a step is taken back with a reason and never deleted. A trucker plans trips with its trucks and drivers. A licence that ended cannot be planned.
- The customs file of the shipment ([ADR 0074](0074-the-customs-file-of-a-shipment.md)) shows the steps of the broker beside its own lines. A person checks a line against its paper and writes it down; nothing is taken over by itself.
- What is reported is shown as reported by the service provider. It moves no customs file, no declaration and no date of the shipment: those have sources of their own (ADR 0053, 0074).
- A provider sees the shipment, its goods without prices, and the prices agreed with itself. After a refusal or when the work is taken back it sees the goods no more. The customer never sees the costs or the own notes of a provider.
- An invoice (`ops.provider_invoice`) belongs to one provider, one customer and one currency. The lines are fixed when it is sent. A mistake is corrected by cancelling, which makes a new draft of the same lines. Money paid out for the customer is claimed back with a claim request ([ADR 0108](0108-claim-requests-for-tariff-charges.md)).
- The customer accepts or disputes it on INVOICES OF SERVICE PROVIDERS. PAID is worked out from the payments, never stored.
- Costs and invoices are for managers and Finance.

## Other ways looked at

- **A tenant of its own for every provider, with its own shipments.** Then the same shipment exists twice, and the app no longer starts from approved orders.
- **Reported steps that move the milestones.** A broker's word would then change the customs days on which demurrage is counted.
- **Accepted invoices straight into the landed cost.** The split over goods and the exchange rate are decided there; for now the invoice is entered there as a bill.

## Consequences

- The app does not send invoices to the tax authority. Where an electronic invoice is required, its number is written down.
- No credit notes and no e-mails yet; notices go to the inbox.
- A new trade needs its steps in `ops.fn_provider_steps`, its page and its category.
