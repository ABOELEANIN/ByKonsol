# 0122. Somebody else than the shipper or the consignee may be on the bill

- Status: Accepted
- Date: 2027-01-01
- Changes: [0020](0020-approvals-that-can-be-trusted.md)

## Context

The owner exports to a consignee and bills another organization, and imports from a shipper and is billed by another one. That organization may be in the same country as the consignee or shipper, or in another. The app knew one external organization for each order, and took it for the vendor or customer, the shipper or consignee, and the seller or buyer at once.

## Decision

- The order says it. `public.purchase_orders.billing_party_id` is BILLED BY and `public.sales_orders.billing_party_id` is BILL TO: any external organization of the organization, in any country. Empty means the vendor or customer itself, which is never stored as somebody else.
- It is entered in the order, in the Excel form, from a mapped report, by the AI reading of a file, or sent by the ERP (`billing_tax_id` or `billing_code`). A file or a message that does not name it leaves it as it is.
- It is a term of the approved order: another organization on the bill is another version. A new organization waits for the Logistics Manager, and the order waits with it, as for a new vendor or customer.
- A shipment stores nothing. `ops.fn_shipment_bills` reads it from the orders, so nobody types it twice. It shows on SHIPMENTS and on the tab ORDERS of the shipment.
- A new commercial invoice proposes the organization of the orders as its seller or buyer (`public.fn_shipment_billing`). When the orders name several, a person chooses.
- The packing list and the transport document name the shipper and consignee of the shipment. The commercial invoice names them too when they are not its seller and buyer.

## Consequences

- The flow (foreign or local) still follows the vendor or customer, because the goods move there. Who is billed does not change it.
- "Bill to" in a report of purchase orders is the own organization, so the app suggests that column only for sales orders.
- Invoices of logistics service providers are not touched.
- The vendor or customer that works with the app does not see who else is on the bill.
