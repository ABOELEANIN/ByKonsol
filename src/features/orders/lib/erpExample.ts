/** What every message has to carry; shown to the person who connects the ERP */
export const EXAMPLE = `POST /api/orders/approved
Authorization: Bearer ord_…
Content-Type: application/json

{
  "message_id": "7f3a-1",
  "kind": "PO",
  "order_no": "4500012345",
  "source_order_id": "4500012345",
  "organization_tax_id": "…",
  "status": "approved",
  "revision": 1,
  "party_tax_id": "…",
  "billing_tax_id": "",
  "order_date": "2026-12-01",
  "currency": "USD",
  "incoterm": "CIF",
  "ready_on": "2027-01-10",
  "approved_at": "2026-12-02T09:30:00Z",
  "approved_by": "…",
  "approval_ref": "…",
  "lines": [
    { "source_line_id": "10", "line_no": 1, "item_code": "…", "uom": "KG", "qty": 1000, "unit_price": 2.5 }
  ]
}`
