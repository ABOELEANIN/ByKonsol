# 0019. ByKonsol starts from approved orders

- Status: Accepted
- Date: 2026-12-25

## Context

Release 33 of 25 December 2026 added purchase requests: asking for goods, an approval, and orders made from it. That is work of the business system
(ERP) in which an organization buys and sells, and two systems that both decide about buying contradict each other sooner or later. The owner took the
requests out the same day and set a boundary for the whole system.

## Decision

| Flow     | Mandatory starting point                |
| -------- | --------------------------------------- |
| Inbound  | Approved purchase order for materials   |
| Outbound | Approved sales order for finished goods |

Making, negotiating and approving a commercial order stays upstream, in the ERP or business system where it began. ByKonsol is responsible for what
follows: execution, logistics, customs, compliance, costing and the financial reconciliation.

```mermaid
flowchart LR
  subgraph Upstream[Upstream: ERP or business system]
    N[Need, offers, negotiation] --> A{Approval of the order}
  end
  A -- approved material PO --> IN
  A -- approved finished goods SO --> OUT
  subgraph ByKonsol
    IN[Inbound] --> E[Execution and logistics] --> C[Customs and compliance] --> K[Costing] --> F[Financial reconciliation]
    OUT[Outbound] --> E
  end
  F -- entries and proof --> ERP[Books of the organization]
```

## Consequences

- Nothing is built in front of an order: no requests, no offers of suppliers, no budgets, no approval of an order.
- An order typed by hand records one that was approved upstream; it does not decide about it. An organization can switch typing off and only read
  orders from its source (Settings).
- Quotations of carriers and forwarders belong to the execution of a shipment and stay, as do contracts and bills of service providers.
- `/approvals` is about work done in ByKonsol: claims, figures, settlements, bills and the like.
- Still to do: the app does not yet refuse a shipment without an order, and an order does not yet keep who approved it upstream and when
  (criterion F-2.5 of the [scorecard](../engineering/FUNCTIONAL_SCORECARD.md)).
