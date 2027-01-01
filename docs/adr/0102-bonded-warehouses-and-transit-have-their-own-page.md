# 0102. Bonded warehouses and transit have a switch and a page of their own

- Status: Accepted
- Date: 2027-01-01
- Changes: [0092](0092-regimes-and-import-clearance.md)

## Context

The customs file already knew routes into a bonded warehouse and routes of transit, and kept the goods that are still under control. Nobody could say in which warehouse the goods lie, what a count found, or whether a transit is late. An organization that never uses them still saw both regimes in every list.

## Decision

- `BWH` and `TRN` are compliance modules like the others: they need Customs, and the organization switches them on and off itself. Goods, counts or declarations that are still open keep a module on, and the answer names them. They are on for every organization that had Customs when this release went live, so nothing disappears.
- While a module is off, its routes and its regime are not offered, and the database refuses a new declaration with it. What exists stays to be read.
- The goods stay where they are kept: `cst.file_lot` and `cst.file_move`. A second stock for warehouses would drift from the customs file. `cst.warehouse_stay` only says in which warehouse and at which place a lot lies since when.
- Public and private warehouses follow one procedure. They differ in who runs them, and that is a field of `cst.warehouse`. Another warehouse needs the paper of customs; another place in the same one does not.
- `cst.warehouse_count` compares what was found with the books on the day of the count. Closing it needs the signed list. Customs decides about each difference. A decision about missing goods writes the movement of the customs file itself, with the same paper, and taking the decision back takes that movement back.
- `cst.transit` plans a transit: two customs offices, the approved road, the expected arrival. Departure and arrival are read from the customs file. `cst.transit_step` keeps what was asked and told when goods are late.
- The licence of a warehouse and the arrival of a transit are among the last days. Goods without a place, differences without a decision and transits without a plan are open steps.
- A temporary release keeps its purpose and the place that customs approved. The app warns when the machine was last seen elsewhere; it does not refuse the movement, because the machine is there already.

## Consequences

The app works out no last day for goods in a warehouse and no time limit for a transit: customs gives both. Goods that a count found and no customs file names are written down with the decision; a declaration for them is made in Customs.
