# 0066. Every card starts closed

- Status: Accepted
- Date: 2026-12-29

## Context

Most cards started closed, but some did not: the step that waits in an opened shipment, the orders of a shipment, a
compliance test that did not pass, the settings a person had opened before. The owner asked that all expandable cards in
the app are collapsed as a default.

## Decision

A card that can be opened and closed starts closed, on every page and on every visit. `Panel`, `CollapseCard` and
`SettingsCard` have no option to start open, and what a person opened is not remembered. Only an address that names one
thing opens it: `/settings?open=<id>` and `/shipments?find=<reference>`. A settings card stays
open while the person works in it, when another organization is picked or a theme is chosen. A card has one mark to open it, not a second
HIDE button inside.

## Consequences

Pages are short and look the same on every visit. Work on a waiting step takes one more click. The screen tests check on
every page that nothing stands open at first. Menus, windows and filters are not cards and stay as they are.
