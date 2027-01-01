# 0099. How and why goods leave the country

- Status: Accepted
- Date: 2027-01-01

## Context

Every export had one regime, EXPORT. Nobody saw whether a declaration settles goods under temporary admission, proves an export for a drawback or may get export support, and nothing asked why the goods leave. The declaration itself writes one movement; what it does for the duty of the materials is another question.

## Decision

- How the goods leave is a procedure of `cst.customs_procedure`: EXF, EXT, REX, EAD, EDR, EFR and EEZ. Nobody chooses it: it follows from the route of the customs file, and without a route from the regime and the place the goods leave from.
- Why they leave is a scenario, one question to Logistics on the page of a FOU: ERT, ERP, EPR, ESM, EEX or ETP (`cst.export_scenario`). Empty means a normal sale of own goods, so a normal sale needs no answer. The capacity ETP proposes the scenario ETP.
- The scenario limits the routes the customs file offers and proposes the purpose. It does not choose a route, and it does not count where the goods leave from or go to a zone: there the place decides.
- What an export does for the duty (settles goods under temporary admission, proves the export for a drawback, may get export support) is shown on the declaration. It follows from the procedure.
- Where a customs broker still has to confirm the match with the official procedure, the list says so (`confirmed`) and the page shows a note. It blocks nothing.

## Consequences

A scenario cannot change any more when the customs file is ready with a route that would not fit; Customs takes that back first. A route that was taken before the scenario stays, and the file says that it does not fit.
