# 0051. Shipping requests are loaded on a shipment, which then gets its number

- Status: Accepted
- Date: 2026-12-27

## Context

Purchasing and Sales create shipping requests (ADR 0041) and the Logistics team plans each of them (ADR 0037 to 0042). Step 3 of the owner's process makes the shipment: one or more
requests travel together, in equipment that the Logistics team chooses, with one service provider.

## Decision

- A shipment is a row of `public.shipments` as before, and so is a request. `loaded_on` names the shipment a request travels on. The goods, charges, invoices and declarations move from the
  request to the shipment; `ops.shipment_line.request_id` says where a line came from. Nothing stands twice.
- `ops.load_plan`, `ops.load_request` and `ops.load_equipment` keep what is put together, who waits for whom, and the equipment with its quantity.
- Requests on one shipment have the same flow, mode of transport, country of origin, port of loading and port of discharge.
- The service provider is the one of the freight service, by contract, tariff or approved quote. With one provider the shipment gets its number at once. With several, those who approve
  (ADR 0049) assign one, and the Logistics team submits again.
- The offer of the provider is kept as it was at that moment, so the rates offered stand beside the equipment that was used.
- The equipment stands behind the number of a shipment, such as (2/20GP, 1/40HC). It is no part of the reference: a shipment from before shows its containers, its truck, or its volume or weight.
- The process steps start with the shipment, no longer with the request. The bill of lading is filled in on the shipment by the Logistics team.

## Other ways looked at

- **The request becomes the shipment.** Several requests on one shipment would need one of them to swallow the others.
- **Equipment in the reference itself.** Papers and messages that name the reference would be wrong after each change.

## Consequences

- A shipment can have goods of several vendors or customers. They do not see each other, so none of them gets the shipment in its portal; each follows its own request.
- A request that waits for a decision cannot be planned again until it is taken off.
