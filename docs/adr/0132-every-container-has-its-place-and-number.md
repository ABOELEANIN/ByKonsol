# 0132. Every container of a shipment has its place and its number in the close-up

- Status: Accepted
- Date: 2027-01-01
- Changes: [0131](0131-my-map-draws-the-vehicles-of-a-shipment.md)

## Context

Every port and airport in the close-up of My MAP has 18 marked places, and a container of 40 feet takes two. With more cargo than that the largest shipments gave up containers, so a shipment of two containers showed one. Where more than 18 shipments stood in one port, the last ones were not drawn at all.

## Decision

- While the cargo fits on the marked places, nothing changes. When it does not, `yardPlan` (src/features/my-map/lib/yard.ts) places everything: five rows in place of three, cells of three metres in place of six, and as few layers as are needed on top of each other.
- The number of each container and ULD is written on its four sides and on top; a ULD has its weight on top. Where no number is entered, nothing is written and the details say "Not entered".
- `public.fn_my_map` gives them as `boxes`, in the same form as `trucks`.
- The cargo of other shipments is almost see-through in a full yard while one shipment is chosen, and what is written on it is hidden.
- A click finds one container, not only its shipment. Its number, weight and timers are marked at the side.

## Consequences

Containers of different shipments may stand on each other, as in a real yard. Ships and planes keep the places of their models, which are more than any one of them carries today.
