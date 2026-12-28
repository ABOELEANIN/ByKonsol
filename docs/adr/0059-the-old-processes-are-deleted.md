# 0059. The four processes of before are deleted

- Status: Accepted
- Date: 2026-12-28

## Context

The owner writes the workflow of FIN, FOU, LIN and LOU from nothing, step by step: THE TRIGGER, THE PLAN, THE SHIPMENT and THE JOURNEY so far. The app still had its four recommended processes
(Import, Export, Local purchase, Local sale) beside them. ADR 0055 switched six of their steps off and kept the rest, so a shipment had two workflows at once.

## Decision

- The phases, steps, form fields, drawings and published versions of the four processes are deleted, and with them the steps, forms and history that shipments had of them.
- The four rows of `public.templates` stay, with the names of the flows: a shipment belongs to one of them, and it gives the module. They have no steps.
- Shipments, orders, goods, routes, quotations, bookings, costs and documents stay. A quotation or a check of a bill of lading only loses its link to a step.
- On the page SHIPMENTS a shipment without steps stands where its journey stands: THE JOURNEY until the goods leave, then ON THE WAY, then ARRIVED. It is late when the planned day is over.
- The page of a shipment shows the four steps with the day each was done.
- A process that an organization builds itself works as before, and its phases stand behind the four steps.
- The rows that the reset of the demo would put back are taken out of its list, so the old steps cannot return.

## Other ways looked at

- **Replace the old steps one by one.** Two workflows would stay beside each other until the last step is written.
- **Delete the templates too.** Every shipment needs its flow, and thirty functions read it from there.

## Consequences

- After THE JOURNEY no step asks for the declaration, the delivery or the costs until the owner has written it. The pages for customs, landed cost and documents work without steps.
- A shipment is closed with the buttons on its page.
- There is no way back other than the backup that is made before the change.
