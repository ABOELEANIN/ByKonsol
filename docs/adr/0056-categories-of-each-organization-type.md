# 0056. Each organization type has its categories

- Status: Accepted
- Date: 2026-12-28

## Context

The Master Data list EXTERNAL ORGANIZATION CATEGORY (`md.pct`) was only a list: no organization had a category. Steps, quotations and contracts said forwarder, trucker, broker or
shipping line in words of their own. The owner gave the categories of LSP, MFG, BNK, TRD and SVC, and asked for the same principle for GOV, NGO, NPO, IGO and FGE.

## Decision

- A category belongs to one organization type (`md.pct.org_type`). Its code has four letters and is used once in the whole list. Names are kept in 12 languages.
- An external organization has one or more of the categories of its type, kept in `ops.organization_category` for each organization that works with it.
  Whoever works as a logistics provider, carrier, customs broker or warehouse can also have those of LSP, whatever its type.
- They are ticked in the window of the organization, part CATEGORIES, by the Logistics team and by people who may change external organizations. The list can be filtered by them.
- When the type of an organization changes, the categories of the old type go.
- The ten of LSP are also the database type `lsp_role` and the kind of party of a contract. A contract keeps CARRIER for airlines, railways and couriers, and INSURER, SUPPLIER and OTHER.
- Old rows with a successor got the new code. The ten kinds of vendors and customers without one (CPX, SPR, EBB, MFR, MLC, OSC, MOT, MRK, DOM, ERT) were deleted.

## Other ways looked at

- **One category for each organization.** A forwarder is often a non-vessel operating carrier and a customs broker too.
- **The category on the organization itself, for everybody.** Each organization uses a provider for something else.

## Consequences

- A new category is a new row of the Master Data list with its organization type. A new one of LSP also needs the database type and `src/shared/lib/lspCategories.ts`.
- Steps of a customs broker (BRKR) and of a trucking company (TRKR) go to that provider of the shipment; all other categories go to the forwarder, as before.
