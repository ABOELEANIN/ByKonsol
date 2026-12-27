# 0043. The Incoterm belongs to the services, and the comparison to the tender

- Status: Accepted
- Date: 2026-12-27
- Changes: [ADR 0037](0037-logistics-plans-the-route.md), [ADR 0039](0039-a-tender-for-spot-quotes.md), [ADR 0042](0042-the-comparison-is-approved.md)

## Context

The owner looked at the finished step 2 and corrected five points. THE PLAN has three parts: THE MOVEMENT, THE SERVICE and THE TENDER.

## Decision

- **THE MOVEMENT does not depend on the Incoterm.** The card shows only the route. A usual route is for a vendor or customer, a kind of shipment and a mode of
  transport (`ops.party_route` has no Incoterm any more).
- **The Incoterm stands at THE SERVICE**, where it says who arranges what and which services are ticked at first.
- **THE TENDER is one card**: contract, tariff or spot quote for each service, the tender numbers, the preferred carriers and the request, and the comparison.
- **Quotes are compared in Egyptian pounds**, always, with the exchange rates of Master Data (`md.cur.rate_to_egp`). The amount of the quote stands under it.
- **Contract prices are for the Logistics Manager and the Logistics Director** (`public.fn_sees_contract_prices`), and the portal admins, who run the app.
  An External Admin no longer reads them.
- **Who decides gets an e-mail besides the notice in the app**, once for each comparison, with a link to the form. The notice does not wait for the e-mail.

## Other ways looked at

- **Keeping the Incoterm as an optional part of a usual route.** Two routes for one mode would then need a rule for which one counts.

## Consequences

- Without an exchange rate for one of the currencies no offer is called better, and the selected one needs a reason.
- The page LANDED COST still shows contract prices to the people whose work role covers costs: they enter them there.
