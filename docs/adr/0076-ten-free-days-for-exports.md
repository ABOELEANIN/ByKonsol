# 0076. An FCL export has storage and detention side by side, each with 10 free days

- Status: Accepted
- Date: 2026-12-30

## Context

FCL exports followed the standard tariff of imports: 14 free days, called demurrage, and storage from the first day ([ADR 0067](0067-a-standard-tariff-for-fcl.md)). The owner: for an export storage and detention have
10 free days, and both count from the gate in at the port until the container is loaded on board.

## Decision

- Exports have a standard tariff of their own. `ops.contract.standard_for` says `IMPORT` or `EXPORT`; a platform admin changes the two apart.
- Each of the two charges has its own 10 free days. They run at the same time. The prices a day are those of imports, because no others were given.
- The charge of the shipping line is called detention for an export: on My MAP, on the card of the shipment and in the landed cost. It stays the same service of a contract (`DDEM`).
- The days still end at `ON_BOARD`, else `LOADED`, else `DEPARTURE` (`ops.fn_port_dates`).

## Other ways looked at

- **Two numbers of free days on one tariff line.** Every contract would show a second box that only the standard needs.

## Consequences

- An export with a contract or typed values keeps them; the standard comes last.
