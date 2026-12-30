# 0072. Every site has a defined place: a UN/LOCODE or a location of LOCATIONS & SITES

- Status: Accepted
- Date: 2026-12-30

## Context

A site of an organization said its country, a city typed by hand and an address. Two people wrote the same town in two ways, a governorate stood where a city belongs, and no program could tell where the site is.
The owner: all sites of Portal Customers, and those of external organizations too, have to be defined, by a UN/LOCODE or by a location created in LOCATIONS & SITES.

## Decision

- A site (`core.org_locations`, and `goods_services.site` for customs sites and warehouses) has one place: a UN/LOCODE in `loc_code`, or a location in `place_tenant` and `place_loc`. Foreign keys keep both true, and a
  location that a site uses cannot be deleted.
- The functions that save a site refuse one without a place. The forms share one box, `src/shared/ui/SitePlace.tsx`: it finds locations and UN/LOCODE together and adds a new location on the spot, with the rights and
  the way of entry of the list LOCATIONS & SITES.
- The place must be in the country of the site. A location belongs to one organization: the Portal Customer whose site it is, or the one that keeps the external organization on its list.
- Sites from before are not guessed. They stay as they are, the card SITES WITHOUT A PLACE on the page LOCATIONS & SITES lists them, and one that is changed gets its place then.
- A location can have a latitude and a longitude. My MAP uses them for a site without its own point.

## Other ways looked at

- **A rule on the column itself.** It would refuse the more than two thousand sites that have no place yet, or need one invented for them.
- **Only UN/LOCODE.** Many industrial areas and new towns have none.
- **Shared locations for everybody.** One customer would see and change what others typed.

## Consequences

- A new function that saves a site calls `core.fn_place_read`, and a new form uses `SitePlace`.
- `LOC_CODE` of the list of branches is a location, `UNL_CODE` beside it the UN/LOCODE.
