# 0090. Every shipment has one customs file, with several declarations

- Status: Accepted
- Date: 2027-01-01

## Context

One shipment often needs several customs declarations: raw materials and spare parts under different regimes, or two containers of which one was left in a transit port and comes on another day. The app counted a shipment as released with its
first released declaration, and the first declaration took it off the list TO DECLARE. The owner decided: one customs file for each shipment with several declarations, opened with the shipment.

## Decision

- `cst.shipment_customs` is the whole file, one row for each shipment, with a number of its own such as CST-00001. The parts in `cst.customs_file` stay below it. No other table of files is made.
- A shipment is released when every declaration is released and no goods are left, or a person wrote down why the other goods never come, with a paper. `cst.fn_cleared` is the one place that says it: the day RELEASED, the next step, the list TO
  DECLARE and the page of the shipment ask it. An older declaration without the source of its goods is taken to hold everything.
- The app proposes a regime for the goods that are left, from the class of the order line, then from the route of the file. A person starts and corrects the declaration. The app never files one.
- A declaration belongs to the part a person chose, to the only part, or to the only part with its regime. Otherwise the list of files says that somebody has to choose, and the app does not guess.
- `cst.declaration.filed_by` says through Nafeza or by hand. By hand it needs its number, customs office, day, reason and paper before it leaves the draft.
- `cst.declaration_container` names the containers of a declaration. A container leaves customs when everything declared for it is released, or with a paper of customs (`cst.container_early`). Without any declaration in the app, or with
  declarations that name no container, nothing is refused. A container left in another port keeps its port and its new day, and the customs team is told when it arrives.
- A declaration starts from a shipment with approved orders, not from a shipping request, for the organizations whose orders need an approval.

## Consequences

Shipments that were released with their first declaration can show goods that are left. That is meant: the numbers were too good before. The rule for containers counts only for those who name them, so nothing stops on the day of the change.
