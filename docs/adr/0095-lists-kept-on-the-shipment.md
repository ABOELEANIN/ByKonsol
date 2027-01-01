# 0095. The 20 import tabs find their data on the shipment, and six lists are kept there

- Status: Accepted
- Date: 2027-01-01

## Context

The owner asked for an import file with 20 tabs. They stand in the 22 tabs of the shipment page (ADR 0094). Most of their data was kept already, on other pages. For six subjects there was no place at all: the content of each package, how a customs value is built, the answer of each authority, inspections and samples with their result, the value customs accepted, and disputes.

## Decision

- What is kept elsewhere is only shown: supplier and manufacturer on PURCHASE / SALES ORDERS, the company with its registers and licences on CUSTOMS READINESS, the lines and corrections of the declarations, accepted invoices of service providers on EXPENSES, goods under customs control, drawback entitlements and everything that is stopped on CUSTOMS OBLIGATIONS. A link leads to the page that owns it.
- Six tables keep what was missing: `ops.packing_row`, `cst.valuation`, `cst.approval`, `cst.inspection`, `cst.accepted_value` and `cst.dispute`. One function writes them all, `public.fn_shipment_record_save`, with one writer for each. Logistics writes the packing list, Customs the rest.
- The page gives each new line its id. So a second press on SAVE changes the same line and does not make a second one.
- A line is never deleted. It is removed with a reason, and stays in the history.
- The packing list cannot hold more than the shipment. A package can be any kind of package, from a carton to goods in bulk. Once Customs confirmed the packing list, a change of its packages asks Customs for a new look.
- The accepted value stands in a table of its own and not on the declaration line: a filed declaration keeps what was declared.
- The six customs valuation methods follow the WTO agreement. A later method needs the reason why the ones before do not apply.
- `cst.fn_tab_states` says for each tab whether it is done, open or not needed. Nobody types it. The page shows it beside the name of the tab with the reason in words, and a group counts its open tabs.
- Approvals with a last day are reminded like permits, until customs released the shipment.

## Consequences

Exports have the same lists. The mandate of a customs broker is not kept yet, so CUSTOMS READINESS names only the broker. Customs finance (release 16) brings the method and the additions to each line, and the case file of a dispute (release 18) builds on `cst.dispute`.
