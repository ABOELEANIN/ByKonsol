# 0037. The Logistics team plans the route of a shipment

- Status: Accepted
- Date: 2026-12-27

## Context

Purchasing or Sales creates the shipment (step 1, [ADR 0036](0036-a-team-creates-the-shipment.md)). Until now the same form asked for the mode of transport
and the ports, which these teams do not decide, and no place held the facilities the goods leave and reach.

## Decision

- **Step 2 is called THE PLAN**: the Logistics team, the managers and the portal admins see by the Incoterm (`md.inc`) who arranges each part of the way, and
  choose the route. FIN and FOU: mode of transport (MOT), origin facility (OFC), port of loading (POL), port of transit (POT), port of discharge
  (POD), port of filing (POF) and destination facility (DFC). The port of transit stays empty when the goods go straight. LIN and LOU: MOT, OFC and DFC.
- **Each fact stays in one place.** The mode and the ports are those of `public.shipments` and its journey (`ops.leg`, where the port of transit is the
  first port in between); `ops.shipment_plan` holds only the
  two facilities, the port of filing, and who planned it when.
- **A usual route for each vendor or customer** (`ops.party_route`), by kind of shipment, Incoterm and mode of transport. It fills the boxes of the next
  plan, which a person still checks and saves. The route follows the mode that is chosen; a vendor with several modes has several routes. The Logistics team
  sets the routes beforehand in the window of the vendor or customer (USUAL ROUTES), or keeps one while it plans. A route may leave boxes open.
- **The mode of transport leaves THE TRIGGER.** A new shipment is called NIL-FIN-0001 until its first plan and NIL-FIN-FCL-0001 afterwards. The number itself
  never changes, and a message with the shorter name still finds the shipment.

## Other ways looked at

- **THE PLAN as a step of each process template.** Organizations have templates of their own, and the four kinds of shipment need the same plan everywhere.
- **No step may begin before the plan.** Suppliers often confirm the order before the route is known, so the page shows what waits and stops nothing.

## Consequences

- The place of filing comes from the same list as in the customs declaration. A place nobody has confirmed can be planned; the declaration asks again.
- More parts of this step can be added to `ops.shipment_plan` and the card.
