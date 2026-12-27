# 0047. FCA is chosen as FCS or FCC

- Status: Accepted
- Date: 2026-12-27

## Context

FCA of Incoterms 2020 has two forms. At the premises of the seller, the seller loads the truck of the buyer, who pays the way to the carrier. At any other place,
such as the terminal of the carrier, the seller brings the goods there. The rules of the services (`md.icr`) knew both, as `fcs` and `fcc`, but a person chose
one FCA, and the app read it as the premises of the carrier.

## Decision

- **Two codes instead of one.** FCS is Free Carrier, shipper premises; FCC is Free Carrier, carrier premises. Every list, order, shipping request, invoice and rule
  of a flow has these two: 12 delivery terms instead of 11. The services of a shipment follow the column of its own code.
- **FCA stays in `md.inc`, out of use.** It is the official name both belong to (`icc_rule`). A new record cannot name it.
- **Nobody guesses.** An uploaded order or an order of an ERP that says only FCA is answered with the question which place is meant, because another side pays.
- **Records with FCA became FCC,** as the app had read them until now. An approved version of an order keeps the words that were approved.
- **Printed papers say FCA with its place.** Customs and banks do not know FCS and FCC.

## Other ways looked at

- **FCA with a second field for the place.** Every table, file and screen with an Incoterm would need the field, and it could stay empty.
- **Taking FCA of a file as FCC.** A wrong guess charges the truck to the wrong side.

## Consequences

- The connection of an ERP has to send FCS or FCC. It gets the reason `INCOTERM` when it sends FCA.
- An Incoterm that is set out of use in Master Data can no longer be chosen or saved anywhere.
