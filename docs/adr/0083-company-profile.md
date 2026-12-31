# 0083. The company profile, and the capacity of each import and export

- Status: Accepted
- Date: 2026-12-31

## Context

The owner sent lists of the legal structures, the main businesses and the import and export capacities of a company in Egypt, and asked that the app takes them into account. The app knew none of them. The customs file has the purpose of one
shipment, but nobody was told which purpose fits the company, and a purpose for the supplies of a service activity was missing.

## Decision

- The main business is the organization type, one list (`core.org_type`). Three types are new: MFT makes and trades goods, AGR is agricultural, CON is construction and contracting. SVC is now SRV. LSP keeps its code, because the directory and
  the roles of logistics providers use it. A type offered at registration has `at_registration`, the capacities it proposes, and an `activity` for `public.module_fit`. MFT has the categories of MFG and TRD.
- `core.company_profile` holds the legal structure, the capacities and the numbers of the importers and exporters registers. It is a table of its own because other organizations can read `core.organizations`, and these facts are not for them.
  People read and write it through `public.fn_company_profile_get` and `fn_company_profile_save`, one form with one save, which also takes the main business and the operating regime of 0082.
- The seven legal structures (`core.legal_structure`) are Egyptian. Another one, and one of another country, is typed.
- A FIN or FOU carries one capacity (`public.shipments.trade_capacity`, list `core.trade_capacity`). The database fills it in when only one fits (`ops.trg_shipment_capacity`), otherwise a person chooses it on the new request or on the shipment.
  The customs file opens a route with the purpose that belongs to the capacity. The customs team can choose another one.
- The register numbers, their expiry dates and the paid-up capital of the importers register are reminders. The rules come from an old decree in an unofficial translation and from summaries of a new one, and no customs broker has confirmed them.
  So nothing is blocked.

## Consequences

REX is a capacity here and a customs regime elsewhere: a screen always says which of the two it shows. Organizations from before have no capacity until their Logistics Manager picks one, and their shipments have none until a person chooses.
The app cannot yet warn when goods imported for own use are sold, because a lot does not know its import shipment.
