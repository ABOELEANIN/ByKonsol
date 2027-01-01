# 0103. Exports, goods abroad for a time, re-exports and re-imports have pages, and returns cross the customs border

- Status: Accepted
- Date: 2027-01-01
- Changes: [0086](0086-returns-on-the-mainland.md), [0092](0092-regimes-and-import-clearance.md)

## Context

The customs file knew the routes of temporary exports, re-exports and re-imports, but nobody could see in one place which goods are abroad until when, what came back, or how customs knows that goods are the same. A return over the customs border was refused, because the app could not open its customs file as a return.

## Decision

- `EXF`, `EXT`, `REX` and `RIM` are compliance modules with one page each. All four pages are one list, `public.fn_regime_home`, over the customs files of a regime. They keep no second record of goods.
- `EXF` has no choice of its own: every export needs it, so it is on as long as Customs is on, and its switch says so. The other three work like every module; open goods and declarations keep them on.
- A permanent export shows what waits for it: temporary admission, drawback and export support, each with the application or claim that stands for it.
- `cst.same_goods` keeps the proof that goods are the same: the way, the paper and the day. One proof does the task IDENTITY of the customs file, and taking back the last one opens it again. A file that is ready for the declaration keeps its last proof.
- The border between the two sides decides the kind of a return, as for every shipment: goods go back to a vendor with an LOU or an FOU, goods of a customer come back with an LIN or a FIN. A partner that moved into a zone since the first shipment is now over the border.
- A return over the border needs its flow, and with Customs on also `REX` or `RIM` for an organization on the mainland. The answer names what is off. An organization in a zone uses the routes of its zone.
- The customs file of a return starts with the use "Returned" and the number of the first declaration. A person still chooses the route, because a final release, a temporary release and a repair have different ones.
- Goods that a mainland organization sent to a zone, or bought from one, use the same routes as goods from abroad. Free and economic zones follow one procedure.

## Consequences

Goods of a return with a FIN come into stock from their import declaration, like every FIN. The app works out no last day for goods abroad: customs gives it. The money of a return is not part of this decision.
