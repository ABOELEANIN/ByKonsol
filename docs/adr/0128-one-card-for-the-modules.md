# 0128. One card for the settings of all modules

- Status: Accepted
- Date: 2027-01-01
- Changes: [0120](0120-four-groups-of-modules.md)

## Context

ALL SETTINGS had a card for each of the four groups of modules. The owner wants one card for the modules, with the groups in it.

## Decision

- MODULE SETTINGS is one card. In it stand LOGISTICS, CUSTOMS, COMPLIANCE and FINANCE MODULES, and in each group its modules with their switches.
- The card and the groups start closed, like every card (0066). `/settings?open=modules` opens the card; the addresses of the groups stay (`logistics-modules`, `customs-modules`, `compliance`, `finance-modules`) and open the card and the group.
- A card says with `holds` which groups it has, and a group is a `SettingsCard` with `inside`.

## Consequences

A module that gets settings of its own shows them under its switch, in its group, and gets no card on the page. USER MODULE SETTINGS stays a card: it is about people.
