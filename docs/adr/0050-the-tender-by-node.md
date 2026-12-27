# 0050. THE TENDER lists its services by node, and a rate can be a tariff

- Status: Accepted
- Date: 2026-12-27

## Context

THE TENDER was one long list in the order of the alphabet. Handling fees and terminal handling fees of the port of loading and of the port of discharge have the same name, so they
looked like doubles. The owner asked for the card split by node, and named fees that are contracts and others that are tariffs. Only storage and demurrage could be a tariff so far.

## Decision

- `public.fn_shipment_tender` gives the node (`move`) of each service, from the same rules (`md.icr`) as THE SERVICE. Both cards show the same groups in the order of the journey:
  origin facility (OFC), port of loading (POL), main transport, port of discharge (POD), destination facility (DFC), the whole shipment.
- `ops.contract.is_tariff` marks a price that is published for everybody, such as the fees of customs or a terminal. Its prices are rows of `ops.contract_price`, as those of a contract.
- A rate with one price shows it in the list to choose from. A percentage of the value is shown as a percentage.

## Other ways looked at

- **A table of its own for tariffs.** It would hold the same columns as a contract and its prices.
- **Longer names** for the services of the two ports. The names belong to the organization, and the node says the same.

## Consequences

- Contract and tariff prices are still shown to managers only.
