# 0075. An import has demurrage in the port and detention after it, with one total of free days

- Status: Accepted
- Date: 2026-12-30

## Context

The days of an FCL import counted from the arrival until the empty container was returned, all under the name demurrage. The owner: demurrage counts from the arrival at the port until the container leaves it, detention
from there until it is returned, and the free days are one total for both.

## Decision

- Demurrage uses the free days first. What is left when the container leaves the port counts for detention. The sum of both is the same as before.
- A day of detention costs what a day of demurrage costs, and a price that rises with the days goes on rising. Nobody gave another price.
- A container left the port on its own day (`ops.consignment_unit.left_on`). While no container of the shipment has one, the shipment decides: `GATE_OUT`, else its delivery.
- `ops.fn_unit_days` returns both: `charged_days` and `amount` for the two together, `port_charged` and `port_amount` for demurrage alone. The landed cost still books one cost.
- My MAP shows a timer DETENTION for a container that left the port. The list and the close-up show the one that runs now.
- Exports and storage count as before ([ADR 0067](0067-a-standard-tariff-for-fcl.md)).

## Other ways looked at

- **Free days for each of the two.** The owner asked for one total.
- **A tariff line of its own for detention.** It can follow when a shipping line gives another price.

## Consequences

- Without a day of leaving the port, all days are demurrage until somebody records it.
