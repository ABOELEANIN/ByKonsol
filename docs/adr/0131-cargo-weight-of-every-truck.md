# 0131. Every truck of a booking has its cargo weight

- Status: Accepted
- Date: 2027-01-01

## Context

The close-up of My MAP shows each truck with its number, its driver and the weight it carries. The line of a truck
([0080](0080-every-truck-and-container.md)) had no box for that weight, so a truck that a person booked never had one.

## Decision

The line of a truck has CARGO WEIGHT (KG), for the Logistics team in STEP 4 and for the service provider in its booking.
It is kept in `ops.consignment_unit.gross_kg`, as the gross weight of a container is. Nobody has to fill it in. The form
adds the trucks up beside the weight of the shipment and says when they differ: at once when they carry more, and when
every truck has its weight and they carry less. This is advice, and nothing is refused.

## Consequences

A blank request to another service provider keeps the weights, because they belong to the goods and not to the truck.
Bookings made before this have no weight until somebody enters it.
