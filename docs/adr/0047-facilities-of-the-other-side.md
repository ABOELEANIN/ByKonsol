# 0047. Goods leave a facility of the vendor and arrive at one of the customer

- Status: Accepted
- Date: 2026-12-27

## Context

The owner decided: in FIN and LIN the origin facility (OFC) cannot be a facility of the organization itself, it is the shipper's facility in the country of origin.
In FOU and LOU the destination facility (DFC) cannot be a facility of the organization itself, it is a facility in the country of destination. The boxes did list the
facilities of the vendor or customer, but in every country, and did not say whose they were.

## Decision

- **One rule in the database.** `ops.fn_party_sites` gives the facilities of the vendor or customer that fit a kind of shipment. THE MOVEMENT, the usual routes and the
  check before saving all use it.
- **FIN and FOU: another country.** Facilities outside the country of the organization. When the vendor or customer has none, all its facilities are offered: an organization in a
  free or economic zone is in the same country, and its goods still cross the customs border.
- **LIN and LOU: the own country.**
- **Never the organization itself**, also when it is named as its own vendor or customer.
- **The box says whose facilities it lists**, with the word Vendor or Customer before the name.

## Other ways looked at

- **A country of origin on the shipment.** It is asked for in step 3, after the route is planned, so it cannot limit the route yet.

## Consequences

- A facility without a country is offered for every kind of shipment, so that old records can still be used.
- A vendor or customer without a facility in the right country needs one first; the box says so and links to its record.
