# 0098. No data is typed twice, and a submitted declaration keeps its values

- Status: Accepted
- Date: 2027-01-01

## Context

Logistics records the order, the goods, the ports, the invoice and the weights. Customs typed many of them again, and a later change on the shipment did not reach the declaration, or changed what was already submitted. The HS code that customs accepted was written over the code of the company, so nobody saw the difference in duty.

## Decision

- `cst.item_profile` is the customs profile of an item: HS code, origin, manufacturer, purpose, authorities and last day. The Customs Manager, the Logistics Director or the Logistics Manager approves it once. It fills every new declaration before the order line and the item. A newer profile ends the one before, which stays to read.
- `cst.hs_accepted` keeps the HS code that customs accepted for one line of one ICD, beside the code of the company. It never changes the item or another declaration. When the codes differ, the page shows the difference in duty, and the same three roles decide with a reason whether to open a dispute. Until then the decision is an open step. Nothing is held back by it.
- A submitted declaration changes its goods, values and currency only with a correction that customs accepted. Triggers check what a person writes; the steps of the app have their own rules.
- `cst.declaration_taken` keeps what the shipment said when a declaration took it over. When the shipment changes, a draft follows, except where Customs wrote something else. A submitted declaration stays, and Customs gets a notice with the old and the new value. `cst.declaration_news` keeps both cases.
- The customs file shows the shipment with `public.fn_file_shipment`, read at that moment. The file keeps no copy.
- A paper can get a newer version. The older one stays to read and names its version.

## Consequences

A quantity of a submitted declaration can no longer be raised by editing it: the rest goes on a second declaration or through a correction. A line that takes goods from several shipment lines does not follow by itself, because no single value would be right.
