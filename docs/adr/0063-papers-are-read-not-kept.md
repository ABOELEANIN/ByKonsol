# 0063. The invoice and packing list of a request are read, not kept

- Status: Accepted
- Date: 2026-12-29

## Context

Whoever creates an inbound shipping request types the quantities, and the Logistics team plans without knowing the weight and the volume. Both stand in the
papers of the vendor. The owner wants the app to read these papers for the purchaser, not to store them.

## Decision

- **Two optional uploads on THE TRIGGER**, for FIN and LIN, on the side of the organization itself.
- **The invoice is compared.** Every row is matched to an order line of the vendor. The page shows the invoice, the entered quantity, the ordered and the
  still free quantity, and marks each difference. The purchaser decides; nothing is refused because of the invoice.
- **The packing list gives numbers.** Gross and net weight, volume and packages fill boxes that the purchaser checks. They are saved in `ops.shipment_cargo`,
  from where step 3 already takes the size of a request.
- **The files are kept nowhere.** `/api/shipments/read-paper` passes a file to the AI and forgets it: no table, no storage, no log. Only the cost of the
  question is written down (`public.ai_usage`).
- **The AI reads, the code calculates.** The AI is not told the entered or ordered quantities, so it cannot repeat them. Sums, units, volumes from
  length × width × height and the comparison are rules in `lib/readPapers.ts`, with tests.

## Consequences

- An invoice in another unit than the order is shown but not compared.
- When one part of a file cannot be read, nothing of it is shown: half an invoice would show differences that are not there.
- Sales (FOU, LOU) and the portal of a vendor or customer have no upload. The database takes the weight and volume for them too, should they get one.
