# 0108. Tariff charges that a service provider paid are claimed back with a claim request

- Status: Accepted
- Date: 2027-01-01

## Context

Port authorities, customs, Nafeza, carriers and road authorities publish tariffs. These charges are usually paid by the logistics service provider that stands at the place, for its customer, who pays the money back. The app put such money as a line on the invoice of the service provider ([ADR 0079](0079-provider-portals.md)). The owner decided that it is not an invoice: nothing is sold, so there is no price, no tax and no addition.

## Decision

- A claim request (`ops.provider_invoice` with `kind` CLAIM) has a number, pages and a list of its own. Its lines are only costs (`ops.provider_cost`) that the provider paid for the customer, each with the amount of its receipt. An invoice holds only the work of the provider itself.
- It is sent only when every line has the number and the file of its receipt. One payment is claimed once; a refused line and a cancelled claim request leave it free again.
- Who pays follows the place on the journey: the customs broker what is due at the ports, the freight forwarder what the carrier asks, such as the Delivery Order and demurrage, the trucker the tolls. CargoX and the laboratory test (ILAC) of an import are paid by the supplier of the goods, so nobody claims them. When no broker or trucker is given, the provider of the main transport pays. Logistics changes the payer of a charge on the shipment (`ops.shipment_service.paid_by`).
- The provider sees its charges with the amount by the tariff. A higher amount is marked, never refused: storage days and examinations change it.
- The managers of the customer decide line by line, each refusal with a reason. The total is what was accepted.
- An accepted line of a tariff charge goes into the landed cost of the shipment (`goods_services.landed_charge`), at once, or at night when the goods have arrived by then. When that is not possible, the line says why.
- On the shipment, the costs noted by service providers are only those on a claim request that was sent. Own costs of a provider stay with the provider.

## Other ways looked at

- **A table of its own.** Sending, cancelling, payments, rights and history are the same as for an invoice and would exist twice.
- **A lump sum for each place.** Then nobody can compare a charge with its tariff, and the landed cost has no kind of cost.

## Consequences

- Invoices sent before keep the money paid out that they hold. A draft with such a line is saved only after the line is taken off.
- A receipt is a file in the folder of the provider. The customer can open it once the claim request was sent.
- Since [ADR 0118](0118-one-shipment-per-invoice.md) a claim request is for one shipment.
