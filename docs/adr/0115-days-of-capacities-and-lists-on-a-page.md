# 0115. Days of trade capacities, and two lists that are kept on a page

- Status: Accepted
- Date: 2027-01-01
- Changes: [0083](0083-company-profile.md), [0100](0100-the-ucrd-before-the-booking.md), [0107](0107-goeic-and-ntra.md)

## Context

Four small parts were left out of the releases before. A trade capacity had no first and last day. A further port of the new export system, and another last day of GOEIC or NTRA, needed a change of the database. The yearly report took goods in a bonded warehouse for free goods.

## Decision

- `core.capacity_period` holds the first and the last day of a capacity of an organization. Without a row a capacity counts without an end. New shipments are offered only what counts today. A shipment keeps the capacity it has.
- An organization that chose no capacity can still take any. One whose capacities are all over can take none until somebody changes the profile.
- The Portal Super Admin adds and removes ports of the new export system on CUSTOMS OFFICES. The open customs files of exports from that port get the three papers at once, or lose those nobody wrote on. A day in the future is refused, because nothing would add the papers on that day.
- The Portal Super Admin changes the last days of an authority on GOEIC AND NTRA, each with its source. Open flows count with the new number at once.
- `cst.fn_lot_regime` knows `BONDED`, so the yearly report lists these goods under customs.

## Consequences

The lists are one for all organizations. Who changed them and when stands in the change log.
