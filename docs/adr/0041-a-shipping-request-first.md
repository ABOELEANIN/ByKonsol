# 0041. Purchasing and Sales create a shipping request, not a shipment

- Status: Accepted
- Date: 2026-12-27

## Context

[ADR 0036](0036-a-team-creates-the-shipment.md) let Purchasing and Sales create the shipment itself. The owner corrected this: these teams ask for goods to be
shipped. Which goods travel together is decided later, by the Logistics team.

## Decision

- **THE TRIGGER creates a shipping request.** Who may create one, the one vendor or customer, and the choice of orders and goods stay as in ADR 0036.
- **It is the same row as before** (`public.shipments`, told apart by `is_request`). THE PLAN, its services and its tenders hang on it unchanged.
- **It has a number of its own**, such as NIL-SRQ-0001, counted for each organization over all four kinds. The number of a shipment, with its kind and mode of
  transport, is not used up by a request.

## Other ways looked at

- **A table of its own for requests.** The goods, the route, the tenders and their quotes would need a second home or a copy.

## Consequences

- What exists already, and what a web link or START A RUN creates, is a shipment.
- Until the step in which the Logistics team makes shipments of requests exists, a request starts its process steps as a shipment did.
