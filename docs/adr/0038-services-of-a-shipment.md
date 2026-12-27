# 0038. The services of a shipment come from the Incoterm rules of its mode of transport

- Status: Accepted
- Date: 2026-12-27

## Context

Once the route is planned ([ADR 0037](0037-logistics-plans-the-route.md)) the Logistics team needs the services of each move: freight, handling, clearance,
trucks. The Incoterm cost rules (`md.icr`) said who pays each logistics service (`md.svc`), but not for which mode of transport, and no screen read them.
Goods & Services of an organization did not hold these services.

## Decision

- **One table for the rules.** `md.icr` gets the mode of transport (`mot_code`): one row for each kind of shipment, service and mode. The former rows became
  one row for each mode in which the service exists, with the same answers. There is no second table for the setup.
- **A rule has three answers.** The organization arranges it; the vendor or customer does; or the Incoterm leaves it open and the contract decides. Only the
  first are ticked at first. FCA stands twice in the list; a shipment uses the place where the seller hands over to the carrier.
- **The choice holds services of Goods & Services** (`ops.shipment_service`). A logistics service that the organization does not have yet is added to its
  Goods & Services with the first use, linked to `md.svc`. Services it made itself have no rule and are offered for every shipment.
- **The Logistics team decides.** Everything ticked can be changed, and the choice is kept when the mode of transport changes later.

## Other ways looked at

- **A setup of its own for each organization.** The Incoterms are the same for everybody. What differs is in the contract, and that is chosen on the shipment.
- **Fill the services without asking.** Fees such as storage arise only sometimes, so a person confirms the list.

## Consequences

- A new mode of transport needs its rows in Incoterm cost rules, or its shipments only offer the organization's own services.
- The next part of the step, what is contracted and what needs a spot quote, can start from `ops.shipment_service`.
