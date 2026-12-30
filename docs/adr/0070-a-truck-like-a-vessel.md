# 0070. A truck is known by its number and loading date

- Status: Accepted
- Date: 2026-12-30

## Context

A sailing is known by the vessel name and the voyage number. The booking of a truck (ADR 0055) asked for the truck number only, so nothing said which trip of the truck was meant. The owner: "the truck
number acts the same as the vessel name, the truck loading date acts the same as the voyage number".

## Decision

- By road, `ops.leg.vessel_or_flight` is the truck number and `ops.leg.voyage` the loading date, kept as a day (`YYYY-MM-DD`). STEP 4 needs both, for all four flows, and the loading date cannot be after
  the departure. The road consignment note shows both.
- The loading date of the truck is the expected loading date of ADR 0062 as well, so a shipment by road is not asked for it twice. With several shippers or consignees each keeps a date of its own.
- On My MAP the shipments of one organization with the same truck number and loading date share one truck, also when they go to different places or have other dates. Spaces, hyphens and capitals in the
  number do not matter. The truck follows the way of the first of them.
- Trucks from before got the day they were loaded, else the day they left.

## Other ways looked at

- **Columns of their own for trucks.** Every reader of vessel and voyage would need a second case.
- **The same ports and dates too, as for ships.** A truck that delivers to two places on one trip would be drawn twice.

## Consequences

- A train keeps its number only, and a courier at home has neither.
- Two trips of one truck on one day are shown as one.
