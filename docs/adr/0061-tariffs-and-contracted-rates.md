# 0061. A price is for a mode, a truck, a country or a product

- Status: Accepted
- Date: 2026-12-29

## Context

The owner said for each logistics service whether it has a tariff or a contracted rate. Port charges, terminal handling, storage and handling are tariffs of the port authority. Demurrage and the delivery
order are tariffs of each carrier, demurrage for FCL only. Tolls are a tariff of the road authority, Nafeza fees of the customs authority, CargoX per country and ILAC per product. Customs clearance,
trucking, insurance and express freight are contracted, each with several service providers.

`ops.contract_price` could say a port, a container size and dates. It could not say "for FCL", "for a T45", "for goods from Türkiye" or "for this product".

## Decision

- A price has four more limits: modes of transport, a truck or a step of weight or volume (`ops.freight_type`), the country the goods come from, and one product. An empty limit means "all".
- A price per truck is a basis of its own, `TRUCK`.
- `ops.fn_shipment_prices` is the one rule that says which prices fit a shipment. THE TENDER and the offers of STEP 3 both use it.
- An authority is a kind of party of a contract (`AUTHORITY`).
- With several rates for one service, nothing is filled in beforehand: a person chooses. With exactly one, it is.
- The pages CONTRACTS and TARIFFS list all prices of a contract or a tariff under their services, to those who may see prices. Since 1 January 2027 they are two pages (the owner asked for it); both are rows of
  `ops.contract`. A row is a tariff when `is_tariff` is set or when it is published for every organization.

## Other ways looked at

- **A rule per service, "tariff" or "contract", for every organization.** The contract itself already says it is a tariff. A second place could say something else.
- **One contract per mode, country or product.** CargoX alone would need a contract for every country.

## Consequences

- The delivery order tariff depends on the carrier, which is known only after the freight was awarded. Until then every carrier's tariff is offered and a person chooses.
- The landed cost of a consignment does not know the truck, so a price per truck has no amount there.
