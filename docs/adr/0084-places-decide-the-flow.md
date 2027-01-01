# 0084. The places of both sides decide the kind of shipment, and a zone gives its permit first

- Status: Accepted
- Date: 2026-12-31

## Context

FIN and FOU were for vendors and customers of another country, LIN and LOU for those of the own country, unless the Logistics team marked one as foreign (0052). A sale into a free zone or an economic zone needs a customs declaration, but the
app proposed LIN and LOU for it. The app knew the area of an external organization (0069) but not the name of its zone, and one area for all sites of an organization. The owner decided that every sale with a zone on one side goes through
customs, also inside one zone, that all zones follow the same procedure, and that the authority of the zone gives a permit for every transaction before the declaration.

## Decision

- `ops.fn_crosses` answers one question for every page: do goods between these two places cross the customs border? The mark of the Logistics team wins, then the country, then a zone on either side. `ops.fn_foreign` calls it, so the lists of
  vendors and customers follow it too. The kind of a shipping request must agree with the answer.
- The place of an organization is its area and the name of the zone. A vendor or customer in Egypt that is added by hand gives both; who only gives a service, such as a forwarder or a broker, is not asked. The own place comes from the operating regime (0082). A site has its own area only when it differs
  (`core.org_locations.customs_area`, `zone_name`). When an own site differs from the organization, a new request asks for the site.
- A booking waits until both places are known and still give the same kind of shipment. This counts for requests made from now on (`public.shipments.by_places`). Older shipments stay as they are.
- A purchase inside Egypt with a zone on one side may need no ACID. The Logistics Director, the Logistics Manager or a customs approver records it with the reason and the paper (`cst.acid_exemption`). It counts for one vendor and two places,
  and ends when one of the places changes. A declaration keeps the exemption it used.
- `cst.zone_procedure` holds the three linked lists of the zone authorities: customs procedure, customs process and declaration procedure, and which declarations follow. A customs file with a zone on one side has one permit
  (`cst.zone_permit`). The step READY and a declaration beyond DRAFT wait for a permit that is still valid.
- A customs file opens with the real places. Four routes are new: IM15 and IM16 for a buyer in a zone, EX16 and EX17 for a seller in a zone. The seller exports and the buyer imports.

## Consequences

The names of the procedures are read in the language of the person (src/infra/i18n/dict, owner 1 January 2027); in English they stand as the authorities write them. Two procedures (vessels and rigs, infrastructure projects) say that the declaration is not confirmed yet. An organization that nobody has placed counts as the
mainland for planning, and the booking asks. The same goods sold from one zone project to another now need both declarations, which is more work than the circulation permit some free zones use: the owner chose this.
