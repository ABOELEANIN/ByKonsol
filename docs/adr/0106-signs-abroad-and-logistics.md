# 0106. The name of an external organization also says (LSP) and (FRG)

- Status: Accepted
- Date: 2027-01-01

## Context

Organizations of another country showed no sign ([0069](0069-mainland-or-zone-behind-the-name.md)). The owner: (FRG) for external organizations abroad, (LSP) for logistics service providers, defined when they
are created, and both signs where both fit. Providers also work in free zones and economic zones, and a provider in several areas has a company with its own tax ID in each.

## Decision

- `public.fn_party_areas` gives one line for each sign of a name, in the order of the screen: LSP first, then FOREIGN or the area. A screen that is still open from before leaves the new ones out.
- (FRG) follows from the country. Nobody is asked.
- (LSP) follows from what is chosen on creation: the type Logistics & Warehousing Company, or one of the roles logistics service provider, carrier, customs broker, warehouse operator, trucking company and port or
  terminal operator. These are the categories of [0056](0056-categories-of-each-organization-type.md). The short form has a tick for it.
- A provider in Egypt is asked for MAINLAND OR ZONE again. This replaces that part of [0084](0084-places-decide-the-flow.md).
- One organization has one area. Another tax ID is another organization, also when the name is the same. Two with the same name and different areas show (LSP) only, so the form asks to write the area in the name.

## Other ways looked at

- **Several areas on one organization.** Customs papers go by tax ID, and each company has its own.

## Consequences

- A department that may add vendors only is refused when it adds a provider. Before, the provider became a vendor without a word.
