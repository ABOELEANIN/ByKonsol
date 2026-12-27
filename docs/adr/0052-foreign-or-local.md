# 0052. A vendor or customer is either foreign or local

- Status: Accepted
- Date: 2026-12-27

## Context

THE TRIGGER offered the same vendor for FIN and for LIN, and the same customer for FOU and for LOU. The owner: a company is either foreign or local, and the same applies to customers.

## Decision

- `ops.fn_foreign` answers it for one organization and one vendor or customer: another country is foreign (FIN, FOU), the same country is local (LIN, LOU).
- The Logistics team can correct it in the window of the organization (External Organizations, FOREIGN OR LOCAL). It is kept in `core.organization_partners.is_foreign`, and only while
  it differs from the country. A supplier in a free or economic zone of the own country is the usual case: the goods cross a customs border.
- The database refuses a shipping request of the other kind, also from MY PORTAL and from other programs. The lists, the usual routes and the portal offer only what fits.
- When a country is not known, nothing is refused and both kinds are offered.

## Other ways looked at

- **Only the country.** Organizations in the zones would lose their FIN and FOU.
- **A field on the organization itself.** The same organization is foreign for one of our customers and local for another.

## Consequences

- Shipments that exist already stay as they are.
- An organization without a country is asked for nothing: the country is filled in its details.
