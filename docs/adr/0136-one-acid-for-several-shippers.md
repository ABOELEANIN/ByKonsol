# 0136. One ACID for several shippers of an OCNS import

- Status: Accepted
- Date: 2027-01-02

## Context

STEP 4 asked for one ACID number for each shipper of an import ([ADR 0062](0062-a-booking-until-the-goods-are-loaded.md)) and refused the same number for a second shipper. The owner said on 2 January 2027 that
one ACID can count for several shippers of a FIN shipment when three conditions are met.

## Decision

- **One ACID for all shippers is possible** when the mode of transport is OCNS, there is one consignee, and all shippers are in the same country of origin. `ops.fn_acid_shared` is the one place that decides it. The
  country of a shipper is that of the origin facility of its shipping request, else of the port of loading, as on the page where requests are loaded.
- **It is a choice.** The Logistics team takes one ACID for all shippers or one for each. In every other case each shipper needs its own, and the database refuses a number for all.
- The number is kept once in `cst.acid`, marked `all_shippers` and without a shipper. When the conditions end, it does not count any more: the booking and the authorization by Customs ask for the numbers again.
- Going from one way to the other takes the numbers that are not entered again off the shipment. A number that Customs confirmed can be taken off by the customs team only.
- The page where requests are loaded says which of the two applies. The ACID itself is still entered in STEP 4, before the booking is requested.

## Other ways looked at

- **One ACID for all as soon as the conditions are met.** The owner said that it can be one, not that it must be.
- **The same number kept once for each shipper.** A number would stand several times in the lists of customs, and a declaration could not tell which one it uses.

## Consequences

- An authorization by Customs that was given before the numbers changed has to be given again, like after every other change of the ACID.
