# 0054. The journey of a shipment is the booking with its service provider

- Status: Accepted
- Date: 2026-12-28

## Context

A shipment has its number, route, mode, equipment and service provider (ADR 0051). Step 4 of the owner's process books the transport: the Logistics team asks for a booking with the details
filled in, or blank for the service provider to fill in. The card THE JOURNEY and the process steps "Purchase order", "Sales order", "On the way" and "Loading and departure" asked for the same
facts a second time.

## Decision

- THE JOURNEY becomes the card of step 4. The route comes from THE MOVEMENT and is not typed again.
- `ops.booking` keeps the request: who is asked, what was asked for (empty for a blank request), when it was sent and answered, and by whom. The details themselves stay in `ops.leg` and
  `ops.milestone`, where My MAP reads them. The documents cut-off (DCO) and the gate in cut-off (GCO) are two new events there.
- The cut-offs have a date and an hour. Departure and arrival, planned and actual, are days, kept as the beginning of the day in world time.
- The service provider confirms the details or gives other ones in its portal until the goods leave. They count at once; the Logistics team gets a notice and sees what was asked before. It can also
  enter an answer that came by phone or e-mail. Only the Logistics team enters the actual dates.
- Which details are needed depends on the way to travel (`ops.fn_booking_fields`). Between two sites of one country there are no cut-offs.
- The six steps that asked for the order and the transport are switched off (`public.steps.is_active`), not deleted: what was filled in stays. Running shipments pass them.

## Other ways looked at

- **An answer that has to be approved.** It adds a wait to every booking; the Logistics team can request again when an answer does not fit.
- **Columns of its own for the details.** My MAP, the tracking and the days of demurrage read the leg and the events already.

## Consequences

- A shipping request has no journey: the card starts with the shipment.
- `public.fn_shipment_journey` and `public.fn_shipment_journey_save` are no longer used by the app. They stay until the version before this one is no longer needed for a rollback.
