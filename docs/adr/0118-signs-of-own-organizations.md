# 0118. An organization that works with the app shows its area too

- Status: Accepted
- Date: 2027-01-01
- Changes: [0069](0069-mainland-or-zone-behind-the-name.md), [0106](0106-signs-abroad-and-logistics.md)

## Context

Only external organizations had a sign behind their name. On My MAP the shipper read "(FRG)" and the consignee, a company in an economic zone that works with the app, read nothing. The owner asked for the sign there too.

## Decision

- `public.fn_party_areas` also gives the names of the organizations that the person works in, with the area of their operating regime ([0082](0082-modules-of-an-organization.md)): MAINLAND is (MNL), a free zone (FZN), an economic zone (EZN).
- Nobody is asked twice. An organization without an operating regime, one of another country and the operator of the app show nothing.
- COMPANY PROFILE tells the screens when the regime changes, so the sign follows at once.

## Consequences

- The sign stands wherever the name does, also in the side menu. Printed papers and downloaded files keep the registered name.
- A customer that is also an external organization of another one shows its area only where both say the same.
