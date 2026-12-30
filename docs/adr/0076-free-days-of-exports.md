# 0076. An FCL export has 7 free days of storage and 10 of detention, each from its own day

- Status: Accepted
- Date: 2026-12-30

## Context

FCL exports followed the standard tariff of imports: 14 free days, called demurrage, and storage from the first day ([ADR 0067](0067-a-standard-tariff-for-fcl.md)). The owner: storage of an export has 7 free days,
from the gate in at the port until the container is loaded on board; detention has 10 free days, from the gate out until it is loaded on board.

## Decision

- Exports have a standard tariff of their own. `ops.contract.standard_for` says `IMPORT` or `EXPORT`; a platform admin changes the two apart. The prices a day are those of imports, because no others were given.
- The gate out of an export is the day the empty containers are picked up for the shipper: `EMPTY_PICKED_UP`, which STEP 4 records. The gate in is `PORT_IN`. Both charges end at `ON_BOARD`, else `LOADED`, else
  `DEPARTURE`. `ops.fn_port_dates` holds this rule.
- The two charges do not wait for each other. A charge without its first day does not count yet.
- The charge of the shipping line is called detention for an export: on My MAP, on the card of the shipment and in the landed cost. It stays the same service of a contract (`DDEM`).

## Other ways looked at

- **Two numbers of free days on one tariff line.** Every contract would show a second box that only the standard needs.
- **Guessing the day of the empty containers from another date.** It would invent days that cost money.

## Consequences

- An export with a contract or typed values keeps them; the standard comes last.
