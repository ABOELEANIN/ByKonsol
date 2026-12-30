# 0074. Every shipment that customs clears has a customs file

- Status: Accepted
- Date: 2026-12-30

## Context

The owner asked for the clearance of goods in and out of Egypt, for every movement and purpose, inside MyLogistics. His rules: a file cannot be opened without a shipment or order, the trigger is STEP 4 of FIN and
FOU, and the customs module is the start of the compliance modules: all others work from there. The modules kept declarations, duty, guarantees and stocks, but nothing asked first what happens to the goods and which
customs route that means, and nobody saw which papers were missing.

## Decision

- `cst.customs_file` opens by itself from `ops.shipment_handover` (ADR 0073) and hangs on its shipment. A shipment with goods for different routes is split into parts.
- The first question is where the goods are, where they go and what happens to them. `cst.file_route` and `cst.file_fit` say which of 34 routes fit and what they say about the purpose: allowed, on conditions, pending
  verification or out of scope, each with its reason and its legal sources. When nothing fits, a second person decides after a legal review; the app never takes the ordinary release instead.
- A route brings its checklist (`cst.file_step`). The route and its rules are kept with the file as they were when it was chosen; when the rules change later, the file says so.
- The steps of the authority are written down by a person, each with its number or paper, in `cst.customs_file_event`, which is never changed: a wrong line is taken back by a new one.
- The person who chose the route cannot say that the file is ready, agree to the review or close it.
- The file leads to the compliance modules that apply to the route. It keeps no quantities or money of a module, so nothing is counted twice.

The coverage of every route, the matrix and the sources: [CUSTOMS_FILE.md](../engineering/CUSTOMS_FILE.md).

## Other ways looked at

- **An app of its own.** Orders, shipments, declarations and guarantees would exist twice.
- **More fields on `cst.declaration`.** The question comes before the declaration, and one file can have several.

## Consequences

- The rules are no legal advice. A route or period that a broker or lawyer corrects gets a new version in a migration.
- For 18 routes (warehouses, transit, temporary export and others) the file is all there is; since [ADR 0077](0077-goods-under-customs-control.md) it keeps their quantities.
- Nothing is sent to customs. A connection needs an official interface and its own decision.
