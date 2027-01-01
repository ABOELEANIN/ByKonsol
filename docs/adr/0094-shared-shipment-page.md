# 0094. One page for each shipment, with 5 groups and 22 tabs

- Status: Accepted
- Date: 2027-01-01

## Context

The page of a shipment had about twenty cards below each other, and asked the database for all of them at once. What Customs knew of the same shipment stood on other pages, so Logistics and Customs looked at two pictures of it. A second page for
Customs would mean two places for the same data.

## Decision

- `/shipments/[id]` has five groups: OVERVIEW, GOODS AND PAPERS, TRANSPORT, CUSTOMS and COSTS, with 22 tabs in all. Groups and tabs are links with the tab in the address (`?tab=`), so a tab can be sent to a colleague and the back button works.
  On a phone the groups come first and the tabs of the open group below.
- Only the open tab reads its data. The cards that change something kept their place in the code and their functions; they only moved to a tab. The owner of the data (ADR 0087) did not change.
- What no card showed before comes from one reading function, `public.fn_shipment_tab(shipment, tab)`: containers, customs readiness, ACID and UCR, HS codes side by side, declarations, approvals, assessment, obligations, expenses, landed cost
  and history. It never changes anything. The server makes the tables from its answer, so the words of the customs pages do not make the page heavier.
- `public.fn_shipment_tabs` says which tabs a person has: no Customs group without the Customs module or the right to see it, EXPENSES with the right to see costs, LANDED COST also with its module. A tab that somebody does not have leads to the
  overview. A shipping request has five tabs.
- CUSTOMS FILES stays the work list and the place of work of the customs team.
- The file of a list carries the reference of the shipment and its UCRD, or its ACID while it has none.

## Consequences

Somebody it is shared with still sees the short page of before. A link to a shipment opens its overview, where the steps lead to their tabs. New data of a shipment needs a tab first: there is no long page to put it on.
