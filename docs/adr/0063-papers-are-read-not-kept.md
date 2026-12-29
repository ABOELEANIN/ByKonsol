# 0063. The invoice and packing list of a request are read, not kept

- Status: Accepted
- Date: 2026-12-29, for Sales too since the same day

## Context

Whoever creates a shipping request types the quantities, and the Logistics team plans without knowing the weight and the volume. Both stand in the
invoice and the packing list. The owner wants the app to read these papers for Purchasing and for Sales, not to store them.

## Decision

- **Two optional uploads on THE TRIGGER**, for all four flows, on the side of the organization itself: Purchasing for FIN and LIN, Sales for FOU and LOU.
- **The invoice is compared.** Every row is matched to an order line of the vendor or customer. The page shows the invoice, the entered quantity, the ordered and the
  still free quantity, and marks each difference. The person decides; nothing is refused because of the invoice.
- **The packing list gives numbers.** Gross and net weight, volume and packages fill boxes that the person checks. They are saved in `ops.shipment_cargo`,
  from where step 3 already takes the size of a request.
- **The files are kept nowhere.** `/api/shipments/read-paper` passes a file to the AI and forgets it: no table, no storage, no log. Only the cost of the
  question is written down (`public.ai_usage`).
- **The AI reads, the code calculates.** The AI is not told the entered or ordered quantities, so it cannot repeat them. Sums, units, volumes from
  length × width × height and the comparison are rules in `lib/readPapers.ts`, with tests.

## Consequences

- An invoice in another unit than the order is shown but not compared.
- When one part of a file cannot be read, nothing of it is shown: half an invoice would show differences that are not there.
- The portal of a vendor or customer has no upload. The database takes the weight and volume from there too, should it get one.
