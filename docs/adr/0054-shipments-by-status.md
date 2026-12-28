# 0054. The page SHIPMENTS shows one status at a time

- Status: Accepted
- Date: 2026-12-28

## Context

The page SHIPMENTS was one table of the newest 50 shipments. A person had to open the page of each shipment to see where it stands and what to do. The owner asked for a row of tabs, one
for each status, with its shipments below, each of which opens on the data that has to be worked on.

## Decision

- `public.shipments.status` says only whether a shipment is open: a running shipment stays PENDING. The tab of a running shipment is the phase of its first step that is not done yet
  (ORDER, TRANSPORT, CUSTOMS, DELIVERY). A phase that an organization named itself gets its own tab.
- The other tabs are SHIPPING REQUESTS, which are not loaded on a shipment yet, ON HOLD, COMPLETED, CANCELLED, and SHARED WITH US when other organizations share shipments.
- `public.fn_shipment_board` counts the tabs and gives the shipments of one of them, 25 at a time, those that are due first. Module and search filter the numbers too.
- A shipment opens under its line with the form of the step that waits, the same as in MY PORTAL. A shipping request opens with the one card that it needs next: THE MOVEMENT, THE SERVICE,
  THE TENDER, or loading it. What is saved there moves it to its next tab by itself.

## Other ways looked at

- **Tabs from `public.shipments.status`.** Nearly every open shipment would stand under PENDING.
- **Writing the phase into the shipment.** It would have to be kept right by every way a step changes; the steps already say it.

## Consequences

- Where a shipment stands is worked out when the page is read. Finished shipments are counted without looking at their steps.
