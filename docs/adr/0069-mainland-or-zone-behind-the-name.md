# 0069. The name of an external organization says mainland, free zone or economic zone

- Status: Accepted
- Date: 2026-12-30

## Context

Goods that move between the mainland and a zone of the same country cross a customs border. The owner: all external organizations within the same country have to show their type, with
(MNL), (FZN) or (EZN) at the end of the name. Since 2 January 2027 the sign of the mainland is (MNLD). Nothing in the app said where an organization is.

## Decision

- It is kept in `core.organization_partners.customs_area`, for each organization that works with it, next to foreign or local ([0052](0052-foreign-or-local.md)). It is chosen in the window of the
  organization, part MAINLAND OR ZONE, by the Logistics team and by people who may change external organizations. The codes are those of the customs regime of a site.
- Screens write the sign, not the pages: `public.fn_party_areas` gives the names, and the part that translates every screen (`src/infra/i18n/partnerAreas.ts`) puts the sign behind them, also in texts marked
  `translate="no"` and on My MAP. A name that ends with the words "(Free Zone)" shows (FZN) in their place.
- The registered name does not change: fields to fill in, printed papers and files show it without the sign.
- Nobody guesses. An organization where nothing is chosen shows no sign, and neither does one of another country. A name shared by two organizations that differ has none.

## Other ways looked at

- **The sign in the stored name.** It would be printed on customs papers and break the search by name.
- **Every page adds it.** About thirty pages show such names, and a new page would forget it.
- **On the organization itself, for everybody.** One customer could then change what all others see.

## Consequences

- A new page needs nothing. A new way to print or download from the words of a screen has to pass them through `withoutAreas`.
- People who sign in for an external organization do not see the signs of the others.
