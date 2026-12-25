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
- An order keeps the approval that was given upstream: the day, and who approved it or the number of the approval (`approved_on`, `approved_by`,
  `approval_ref` of `public.purchase_orders` and `public.sales_orders`, release 35). It is entered by hand or read from the files that orders come in.
  ByKonsol does not check it against the other system; it is what that system or a person says.
- A shipment starts only from an open order with its approval: `ops.shipment_order` names the orders, and `public.fn_shipment_start` refuses without
  one, also for a start signal from another system. Shipments that were under way before go on without a question.
- START A RUN asks for the mode of transport and the number of the order; a web link takes it from the field `order_no`. A process of shipments that starts by the clock has no
  order, so it cannot be published.
- Three starts need no order of their own: a test run of the process builder, a process inside a shipment that already has its order, and another
  organization that joins such a shipment (`public.fn_shipment_join`).
- Whether the goods of an order are materials or finished goods is not checked; the kind of order decides the way.
