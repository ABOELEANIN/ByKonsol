# 0045. At home the mode of transport is DOM or DEX, and the truck is its equipment

- Status: Accepted
- Date: 2026-12-27

## Context

LIN and LOU shipments used four trucks (TMN, DBB, JMB and T45) as if each were a mode of transport. The owner decided that the mode is DOM, by road, or DEX,
Domestic Express. The trucks are the equipment of DOM and the unit it is counted in; DEX is counted in kilograms.

## Decision

- **Two modes at home.** `ops.fn_flow_modes`, `md.flw.allowed_mot` and `modesOf` say DOM and DEX. In Master Data the row DRF, Mainland Road Freight, is now DOM, and the
  four trucks stand below it as equipment.
- **One set of rows for DOM.** The services per Incoterm (`md.icr`), the modes of a provider (`ops.provider_mode`), the usual routes and the equipment types of a tender
  (`ops.freight_type`) are kept once for DOM. A DOM tender asks the freight for TMN, DBB, JMB and T45; open and closed trucks are not priced apart at home.
- **A shipment keeps its truck** in `shipments.truck_code`. The page of the shipment shows it and My MAP draws it.
- **References say DOM**, such as MNL-LOU-DOM-0088. The count goes on, because it always was one count for all modes of a flow.

## Other ways looked at

- **Refusing a truck where the mode is asked.** Web links of other systems may still send JMB. They mean a DOM shipment with a Jumbo, so that is what they get.

## Consequences

- After THE MOVEMENT the truck of a new DOM shipment is not known yet. It is chosen when the shipment is made in step 3; until then My MAP shows a truck without a type.
