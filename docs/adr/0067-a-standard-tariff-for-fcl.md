# 0067. One standard tariff of demurrage and storage for every FCL import

- Status: Accepted
- Date: 2026-12-29

## Context

My MAP and the landed cost count demurrage and storage with typed values or with the contract chosen on the shipment. An import without either showed no free days and no cost. The owner gave a standard
for every FCL container, by size and for any type: demurrage has 14 free days, then costs USD 50 a day for 20 feet and USD 80 for 40 feet; storage has no free days and costs EGP 250 and EGP 400 a day.

## Decision

- The standard is a published tariff like any other (`ops.contract` without an organization), marked with `is_standard`. There are two, because a contract has one currency. A platform admin changes the prices
  on the page of the contracts, from a day on, so that earlier days keep theirs.
- The order is: typed on the container, typed on the shipment, the contract or tariff chosen on the shipment, the standard. `ops.fn_tariff_or_standard` holds this rule for My MAP and for the landed cost.
- It counts for imports from abroad by FCL only. THE TENDER offers it when a service has no contract or tariff of its own.
- Without a typed size or number of containers, the containers of the shipment give them; containers of several sizes are added up.

## Other ways looked at

- **Writing the values on every shipment.** A later price would not reach them, and nobody could see which values a person had chosen.
- **A contract in every organization.** The same prices would be kept many times.

## Consequences

- A container of 45 feet costs the same as one of 40 feet (owner, 30 December 2026). A container whose size is not known gets the free days without a price.
- A rebuilt database has no currencies, so the migration adds no rows there; the process test makes the tariff itself.
