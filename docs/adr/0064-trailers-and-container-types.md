# 0064. DOM has an open and a closed trailer, and FCL has ten container types

- Status: Accepted
- Date: 2026-12-29

## Context

[ADR 0045](0045-trucks-are-the-equipment-of-dom.md) gave DOM one trailer, T45, and did not price open and closed ones apart. The owner now wants TRO, open, and TRC,
closed, in its place, and more containers under FCL: 20OT, 40OT, 20RF, 40RF, 20FR, 40FR and 20TK. FTL already had TRC.

## Decision

- **T45 becomes TRC.** It was always drawn as a closed trailer. Shipments, tenders, quotes, prices and Master Data that said T45 say TRC; nothing is deleted.
- **TRO is new**, without prices until a contract or a tariff names them.
- **CNS has the same containers as FCL**, because it is a full container too.
- **The size code of ISO 6346** (22U1, 45R1, 22T6) names the new types, where it was rounded to the nearest one before.
- A price of a contract for each container counts for every type in `ops.freight_type`, so a new type needs a row there and no change of a function.

## Consequences

- Another system that still sends T45 gets a DOM shipment with a TRC.
- The files `truck-t45` kept their name until [0125](0125-pictures-of-vehicles-by-code.md).
- A type without a model or an icon of its own is shown by the nearest one until the owner's arrives.
