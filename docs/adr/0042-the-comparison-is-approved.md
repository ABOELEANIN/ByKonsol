# 0042. The comparison of the quotes is approved, and the approval assigns the service provider

- Status: Accepted
- Date: 2026-12-27

## Context

The service providers answer a tender in the portal ([ADR 0040](0040-providers-answer-in-the-portal.md)). The owner wants a comparison form that shows the better rate
and the better transit time and goes to the Logistics Director or Logistics Manager for approval. With every service provider assigned, the shipment is ready for step 3.

## Decision

- **One form for each tender** (`/shipments/[id]/comparison/[tender]`). An offer is one service provider with one carrier. The form marks the better rate and the
  better transit time; the person selects one offer, because the two are often not the same one.
- **Unlike prices are made comparable by the database** (`ops.fn_tender_offers`). Offers in several currencies are compared in US dollars with the exchange rates of
  the Master Data. Of the steps of volume or weight only the step the cargo falls into counts, multiplied by its volume or weight.
- **An offer without the better rate needs a reason**, so the manager sees why it was selected.
- **It is sent when all have answered or the time to respond is over.** A comparison of half of the quotes would not be one.
- **It is an approval like the others** (`ops.tender_comparison`, kind `TENDER` on `/approvals`): the same managers, stand-ins and rule that another person decides.
- **The approval assigns.** The quotes become selected, and the services of the tender get their service provider, carrier and reference. A quote of a tender can
  no longer be selected in another way, neither on the page RATE COMPARISON nor by a direct write.
- **Every service provider is told in the portal** whether its quote was approved. The others do not learn who was.

## Other ways looked at

- **Selecting the lowest price without a person.** Transit time, free days and the carrier matter too, and the owner wants a manager to approve.
- **A service provider for each service of a tender.** The freight and the charges around it are quoted together. What should be split goes into two tenders.

## Consequences

- A refused comparison needs a reason; then another offer can be sent.
- A tender with an approved quote can only be cancelled by the managers who approve.
- The managers see it in the app; there is no e-mail for it.
