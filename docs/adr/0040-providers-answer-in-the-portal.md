# 0040. Service providers answer a tender in the portal, complete and once

- Status: Accepted
- Date: 2026-12-27

## Context

A tender has a number and its service providers ([ADR 0039](0039-a-tender-for-spot-quotes.md)). The owner wants the request to reach them in the portal and by
e-mail, with a time to respond, for the equipment types the Logistics team selects, and with carriers that the Logistics team approved. A quote with something
missing must not be possible.

## Decision

- **Approved carriers stand in the modes of a provider** (`ops.provider_mode`: `quotes` and `carrier`). An organization can be asked for quotes, be a carrier
  (2PL), or both, for each mode of transport. Both ways of a tender, the carriers of the Logistics team and the free choice of the provider, use this list only.
- **What the freight is asked for is Master Data of the database** (`ops.freight_type`): containers, trucks, or steps of volume or weight for each mode of
  transport, with what one price is for. The tender keeps the selection (`ops.tender_type`).
- **A quote is rows of `public.quotations`**, one for each carrier and equipment type, linked to the tender. The page RATE COMPARISON shows them beside the
  quotes typed by hand. A price for one cubic metre or one kilogram has no total, because the volume is not known then.
- **The database refuses an incomplete quote**, not only the screen. The reference of a provider is unique for that provider. A quote is sent once.
- **A late answer is accepted and marked.** The time to respond (8, 24 or 48 hours) tells who was slow; refusing the only price would hurt the shipment.
- **The portal is the record, the e-mail a notice.** The server sends it with a link to the request; without e-mail the request stands in the portal anyway.

## Other ways looked at

- **A link without signing in.** A quote binds the provider, so it must be known who sent it.
- **A table of its own for the answers.** The comparison, the landed cost and the documents of a shipment already read `public.quotations`.

## Consequences

- Providers see the route, the goods and the weight of the shipment, not prices of the goods and not the other providers.
- Which offer wins is not decided yet. That is a later part.
