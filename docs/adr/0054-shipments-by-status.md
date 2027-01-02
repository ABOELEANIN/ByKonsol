# 0054. The page SHIPMENTS shows one status at a time

- Status: Accepted
- Date: 2026-12-28

## Context

The page SHIPMENTS was one table of the newest 50 shipments. A person had to open the page of each shipment to see where it stands and what to do. The owner asked for a row of tabs, one
for each status, with its shipments below, each of which opens on the data that has to be worked on.

## Decision

- `public.shipments.status` says only whether a shipment is open: a running shipment stays PENDING. The tab of a running shipment is the phase of its first step that is not done yet
  (ORDER, TRANSPORT, CUSTOMS, DELIVERY). A phase that an organization named itself gets its own tab.
- The other tabs are SHIPPING REQUESTS, which are not loaded on a shipment yet, ON HOLD, COMPLETED, CANCELLED, and SHARED WITH US when other organizations share shipments.
- `public.fn_shipment_board` counts the tabs and gives the shipments of one of them, 25 at a time, those that are due first. Module and search filter the numbers too.
- A shipment opens under its line with the form of the step that waits, the same as in MY PORTAL. A shipping request opens with the one card that it needs next: THE MOVEMENT, THE SERVICE,
  THE TENDER, or loading it. What is saved there moves it to its next tab by itself.

## Changed on 2026-12-29: nine tabs with numbers

The owner named the tabs after the order of the work. A process that an organization built itself keeps its own phases, as tabs behind the nine.

| Tab         | What stands in it                                                                                                 |
| ----------- | ----------------------------------------------------------------------------------------------------------------- |
| 1_TRIGGER   | Shipping requests without a planned movement                                                                      |
| 2_PLANNING  | Shipping requests with a movement, until they are loaded on a shipment                                            |
| 3_SHIPMENT  | Shipments for which no booking is requested yet                                                                   |
| 4_JOURNEY   | The booking is requested, or the goods are on the way                                                             |
| 5_ARRIVED   | The goods have arrived                                                                                            |
| 6_CUSTOMS   | An import that arrived and is declared to customs, until it is delivered. Exports pass customs before they leave. |
| 7_DELIVERED | The goods are delivered, or the shipment is completed                                                             |
| 8_ON HOLD   | Stopped for now                                                                                                   |
| 9_CANCELLED | Cancelled                                                                                                         |

`?tab=REQUEST`, `ON_THE_WAY` and `COMPLETED` in saved addresses open 1_TRIGGER, 4_JOURNEY and 7_DELIVERED.

## Changed on 2026-12-29: who opens a whole request

The owner's rule: only the Portal Super Admin, the Portal Admin, the Logistics Director and the Logistics Manager open the page of a whole shipping request, `/shipments/<id>`.

- `mayOpenWholeRequest` in `src/infra/session/me.ts` decides it on the server, for the person as whom somebody acts. The list shows OPEN THE WHOLE REQUEST only to them.
- Everybody else who comes with the address, from a message, a search or a saved link, is taken to `/shipments?find=<number>`: the request stands open under its line. A request that was loaded leads to its shipment.
- The line shows all parts of THE PLAN up to the one that is needed next, not only that one, so the Logistics team can still change the movement, the services and the tender.
- The page of a shipment stays open to everybody who could open it.

## Other ways looked at

- **Tabs from `public.shipments.status`.** Nearly every open shipment would stand under PENDING.
- **Writing the phase into the shipment.** It would have to be kept right by every way a step changes; the steps already say it.

## Consequences

- Where a shipment stands is worked out when the page is read. Finished shipments are counted without looking at their steps.

## Changed on 2026-12-29: the orders in the line

- The line shows the country of the vendor or customer beside its name.
- An opened line shows its orders above the card that has to be worked on, each with its date, Incoterm, notes and goods: the quantity of the order and how much of it is on this request or shipment. Each order opens and closes.
- `public.fn_shipment_order_details` gives them, without prices: these stand on the order itself.

## Changed on 2027-01-02: a filter for the mode of transport

- A second row of buttons, MOT, stands beside FLOW. Both work together, filter the numbers on the tabs too, and stand in the address (`?module=FIN&mot=OFCL`).
- Beside a flow only its modes are offered; a chosen mode that does not fit another flow is dropped.
- 0_ORDERS has no MOT row: an order gets its mode of transport when its shipping request is planned.

The side menu no longer has a line for each flow (owner, 2 January 2027): SHIPMENTS is one line, and FLOW chooses the flow there.
