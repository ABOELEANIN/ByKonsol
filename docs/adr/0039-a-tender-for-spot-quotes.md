# 0039. What no contract covers is tendered under a number of its own

- Status: Accepted
- Date: 2026-12-27

## Context

The services of a shipment are chosen ([ADR 0038](0038-services-of-a-shipment.md)). Some have a price in a contract (`ops.contract_price`) or a published or own
tariff (`ops.tariff_line`); the others need a spot quote. The owner wants the Logistics team to decide this for each service, to override a contract for one
shipment only, and to ask at most five service providers that work with the mode of transport.

## Decision

- **The decision stands on the service of the shipment** (`ops.shipment_service`: `way` and `contract_id`). The contract is only read. Without its contract a
  service is undecided again.
- **What covers a service is found, not typed.** A contract price is linked through the kind of cost and its service in Goods & Services, a tariff through the
  logistics service of Master Data. Only what is valid today and fits the ports of the shipment is offered. Prices are shown to managers only, as on the
  page of the contracts.
- **A tender has a number** (`ops.tender`, such as NIL-TND-0001, counted for each organization), its services and at most five providers. A shipment may have
  several tenders, but a service is in one open tender at a time. A cancelled tender stays, and its number is not used again.
- **An open tender holds the plan.** Its services, their spot quotes and the mode of transport stay until the tender is cancelled.
- **Service providers have modes of transport** (`ops.provider_mode`), set by the Logistics team in their own window. A tender lists those that fit; those
  without a setting are listed too and marked, so that nobody is missing without a reason.

## Other ways looked at

- **One tender for each shipment.** Freight and customs clearance go to different companies.
- **Use the quotations of a shipment** (`public.quotations`). They are answers of providers; a tender is the question. A later part can link them.

## Consequences

- Creating a tender sends nothing yet. How the providers are told and how they answer is the next part.
- A new mode of transport is offered in the window of the providers as soon as it is a mode of a shipment.
