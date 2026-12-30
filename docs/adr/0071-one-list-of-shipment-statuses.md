# 0071. The Portal Super Admin sets what leads to each status of a shipment

- Status: Accepted
- Date: 2026-12-30

## Context

My MAP works out the status of a shipment from its recorded events (`ops.milestone`). Which event leads to which status was written in `ops.fn_map_shipments`, the names and colours in the app. The codes of the events stood in no
list. The owner asked to control and adjust the statuses, and to have the event codes as a list of Master Data.

## Decision

- `md.evt` is the list EVENT CODE of Master Data: every event that can happen to a shipment, with its name in 12 languages and its place in the usual order. `ops.milestone.event_code` must be one of it. The codes that the app
  writes by itself can be renamed for people, but the code stays.
- `ops.shipment_status` holds the eight statuses: name, colour, and the events that lead to each in an import, an export and a mainland flow. An empty name or colour means the standard of the app. The card SHIPMENT STATUS SETTINGS
  on ALL SETTINGS changes it, for every organization at once, and only the Portal Super Admin sees it.
- The statuses and their order are fixed. The order is the route, and the place of a shipment on the map depends on it. A status without an event is switched off. An event leads to one status only, per flow.
- Nobody types the status of a shipment. The card DATES OF THE STATUS on its page corrects the actual dates, and the status follows.

## Other ways looked at

- **A status chosen by hand.** It would soon disagree with the dates, and with the place on the map.
- **Statuses for each organization.** The Portal Admin and the Portal Super Admin see the shipments of several organizations on one map, where one colour has to mean one thing.

## Consequences

- A new way to record an event needs its code in `md.evt` first; without it the database refuses the event.
- The tabs of the page SHIPMENTS keep their own rule ([0054](0054-shipments-by-status.md)); a change of the statuses does not move a shipment there.
