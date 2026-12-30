# 0073. STEP 5 goes to customs or to the warehouse, by the flow

- Status: Accepted
- Date: 2026-12-30

## Context

After STEP 4 (ADR 0055, 0062, 0065) the four flows part. The owner: "FIN it goes to the customs module, LIN it goes to the warehouse to unload, LOU it goes to the warehouse to load, FOU it goes to the
customs module", and "the trigger is STEP 4 from FIN and FOU". The customs module knew no way in from a shipment, and nothing recorded what a warehouse did.

## Decision

- `ops.fn_next_step` says which step 5 a shipment has (`CUSTOMS`, `UNLOAD`, `LOAD`) and where it stands (`WAIT`, `OPEN`, `DONE`, `MISSED`). It opens when STEP 4 is finished, or when the goods left
  although it was not. LOU opens with the confirmed booking, because the loading is what ends its STEP 4.
- **The clearance of an export is part of STEP 5** (owner, 2026-12-30: "move that step to STEP 5"). STEP 4 of FOU no longer has the step in which customs clears the goods. Customs gets the shipment where that step
  stood: the booking is confirmed and every step before the loading on board is done. FIN keeps the step in STEP 4, because its goods are cleared in the country they come from.
- The moment it opens is kept once in `ops.shipment_handover`, and the next team gets a notice: the department or work role for customs or the warehouse, else the managers.
- **Customs.** `/customs` has a tab TO DECLARE with the FIN and FOU shipments without a declaration. A declaration (ICD or ECD) starts filled in from the shipment and its orders, and is saved by the
  person. The step is done when every declaration of the shipment is released. Registration and release set `CUSTOMS_DECLARED` and `RELEASED` in `ops.milestone`; days that somebody else entered stay.
- **Warehouse.** The page `/warehouse` and the card on the shipment record date and hour, the quantity and damage of each line, a paper number and a note (`ops.warehouse_work`, `ops.warehouse_line`). The
  Warehouse department, the work role Warehouse Manager and the Logistics team may. A difference or damage needs a note, and the managers hear of it. Held goods are not loaded.
- Loading is the step SHIPPER_LOADED of STEP 4, so it is entered once. Unloading makes the shipment delivered, and arrived when no arrival was entered. Work that was recorded wrong is opened again with a reason.

## Other ways looked at

- **`ops.shipment_line_event`** (picked, packed, dispatched). It belongs to the steps of a process and decides what counts as departed.
- **Opening LOU after STEP 4 too.** The goods would have to be loaded before the warehouse may load them.

## Consequences

- Stock (`goods_services.lot`) does not change yet when goods are loaded or unloaded.
- STEP 4 of FOU can still be open while customs works on the shipment: loading on board and the drafts of the bills come later. The day of loading on board cannot be before the release.
- A service provider no longer enters the clearance of an export. Without a declaration in the app, the day of the release is entered on the card DATES OF THE STATUS.
- Shipments that were on their way before this change have no handover, and stand in the lists all the same.
