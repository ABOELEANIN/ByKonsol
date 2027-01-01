# 0128. Advice on weight and volume, never a refusal

- Status: Accepted
- Date: 2027-01-01
- Changes: [0051](0051-requests-loaded-on-a-shipment.md), [0124](0124-vehicles-by-variant-code.md)

## Context

A shipment can have several vehicles or containers of one or more kinds since STEP 3. The window showed what each of them carries, but nobody compared that with the goods, so a load of six tons could travel in a truck of three. Weight alone does not decide either: one ton of foam can fill twenty trucks.

## Decision

- Where equipment is chosen (`/shipments/load`), where the service provider is assigned, and on THE SHIPMENT, a table shows the weight and the volume of the goods, what the chosen equipment carries together, and how many of one kind the goods need, by weight and by volume.
- It is advice. Nothing is refused, neither fewer nor more trucks: the Logistics team decides.
- The volume of a vehicle is that of its closed body, from an inner height of 150 cm. The height of an open bed is that of its sides, so it has no volume, and the table says that it is missing. So it does for a payload nobody confirmed and for a request without weight or volume. A missing figure never counts as zero.

## Consequences

The volume is the whole cargo space. Gaps, pallets and goods that cannot be stacked need more, which the text says. `src/features/shipments/lib/fit.ts` is the only place that compares.
