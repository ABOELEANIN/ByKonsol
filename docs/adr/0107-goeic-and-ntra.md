# 0107. One flow for each authority: GOEIC and NTRA

- Status: Accepted
- Date: 2027-01-01
- Changes: [0092](0092-regimes-and-import-clearance.md)

## Context

An approval of an authority was one line on a shipment: asked, granted or refused. GOEIC and NTRA work in steps with their own papers and last days, can look at a part of the goods, can hand goods over under custody before the result, and can refuse goods that later pass an appeal. Nothing held back a release that was too early, and nothing held goods under custody in the warehouse.

## Decision

- Each authority has its own flow, `cst.authority_case`, with its goods and quantities in `cst.authority_case_line`. A flow belongs to the shipment of an import. Two authorities can look at the same line; one authority can have several flows for parts of a line.
- The statuses stand in `ops.status_value` under the area of the authority, so that the Portal Super Admin names and colours them on the same page as the other statuses. `cst.authority_status` gives each one a meaning, and the code knows only the meanings: wait, samples, laboratory, custody, clear, refused, appeal, gone, not needed.
- A status is never changed. `cst.authority_step` only grows; the last status can be taken back with a reason and stays visible. A person names the step that is taken back, so two people at once do not take back two.
- `cst.authority_scope` says which goods an authority looks at, by the first digits of the HS code, for every industry. A rule for a whole code stops the release. A rule that means only some goods of a code stops nothing: OPEN STEPS asks a person. The same holds for goods whose code is shorter than the rule. The mark of an authority in the customs profile of an item counts like a whole code.
- Customs releases at most what every authority has cleared for certain. Two authorities that each clear 60 of 100 may have cleared different goods, so 20 can be released. The check runs when a declaration for home use or drawback becomes released, at the end of the transaction. Goods that stay under customs control are not asked.
- Custody lets customs release the goods, and keeps the lot where it is: it cannot be used in production, loaded, sold or moved before the result.
- NTRA wants the type approval of the model and, for goods that are sold, the import permit. Both are permits of the organization. Nothing is requested while one is missing. The model has to be written exactly as it was approved.
- The last days stand in `cst.authority_day` and show among the last days of customs.
- Goods that never need an inspection, for example inputs of the own factory, are written down once with the paper that says so, in `cst.authority_exempt`.

## Consequences

The list of HS codes was read from Annex 8 of GOEIC and from the customs tariff. A customs broker has not confirmed it, and the page says so. A new authority with a flow of its own needs rows in the tables, a status area and its texts, but no new page.
