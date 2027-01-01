# 0128. Settings of one kind stand in one card

- Status: Accepted
- Date: 2027-01-01
- Changes: [0120](0120-four-groups-of-modules.md)

## Context

ALL SETTINGS had a card for each of the four groups of modules, and a card for each way in which data is entered. The owner wants one card for the modules and one for the entry settings, with groups in them.

## Decision

- MODULE SETTINGS is one card. In it stand LOGISTICS, CUSTOMS, COMPLIANCE and FINANCE MODULES, and in each group its modules with their switches.
- ENTRY SETTINGS is one card with seven groups: sales orders, purchase orders, locations & sites, bills of material, external organizations, exchange rates, goods & services. Sales and purchase orders shared a card; now each has its own SAVE. Who may see or change a setting stays as it was: a group shows itself only to them, and somebody who may change none does not see the card.
- The cards and the groups start closed, like every card (0066). `/settings?open=modules` and `/settings?open=order-entry` open the cards; the addresses of the groups stay, such as `compliance` and `goods-entry`, and open the card and the group.
- A card says with `holds` which groups it has, and a group is a `SettingsCard` with `inside`.

## Consequences

A module that gets settings of its own shows them under its switch, in its group, and gets no card on the page. USER MODULE SETTINGS stays a card: it is about people.
