# 0096. A shipment has eight statuses side by side, and nobody types one

- Status: Accepted
- Date: 2027-01-01

## Context

One status cannot say where a shipment is, whether customs released it, whether the duties are paid and whether goods under customs control are settled. The owner asked for eight independent statuses in the overview: commercial, logistics, customs, regulatory, financial, delivery, customs liability and reconciliation. The Portal Super Admin controls the list.

## Decision

- `public.fn_shipment_statuses_of` answers all eight. Each has a function of its own that reads what people recorded. No status is stored, so none can be wrong after a correction.
- The logistics status is the one of My MAP. `ops.fn_map_shipments` got a parameter for one shipment, so the same query gives both.
- Of several orders, declarations or lines, the one furthest behind counts, with its number ("Under inspection, 1 of 3"). Partly released means: all declarations are released, and goods are left that are not declared.
- What is stopped or needs an answer comes before the rest: on hold, refused, expired, overdue.
- Customs releases nothing before it is paid. So a released declaration without the figure of its payment shows as paid. A declaration without duties shows "Nothing due".
- Customs liability counts goods under customs control: temporary admission, temporary import, zones, customs warehouses and transit. A drawback is money to get back and no liability, so it shows in the reconciliation.
- Without the Customs module, and for goods inside the country, only commercial, logistics and delivery show.
- The values stand in `ops.status_value`. Those of the app can be renamed and recoloured, never removed, because rules use them. An own status has a place behind a value of the app and an event. It shows while the shipment stands at that place and the event is recorded.

## Consequences

My MAP keeps its eight values: an own logistics status shows on the page of the shipment with the value of the map below it. The reconciliation follows the claims and settlements that exist. Release 11 (one settlement for several lines) and release 17 (the page RECONCILIATION) set the values that nothing leads to yet, such as "Pending supporting documents".
