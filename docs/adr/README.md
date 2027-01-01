# Architecture decision records

One short file per decision that shapes the code for a long time (format: Michael Nygard's ADR).
Number them in order, never reuse a number, and do not edit an accepted record: write a new one that
supersedes it.

| No.                                                                  | Decision                                                                                                                     | Status   |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------- |
| [0001](0001-record-decisions.md)                                     | Record architecture decisions                                                                                                | Accepted |
| [0002](0002-feature-folders.md)                                      | Group code by business area (feature folders)                                                                                | Accepted |
| [0003](0003-database-enforces-access.md)                             | The database enforces access, not the screens                                                                                | Accepted |
| [0004](0004-twelve-languages.md)                                     | Every interface text in 12 languages                                                                                         | Accepted |
| [0005](0005-test-site-then-go-live.md)                               | One repository, test site first, live on "go live"                                                                           | Accepted |
| [0006](0006-data-access.md)                                          | Each feature calls the database only from data/                                                                              | Accepted |
| [0007](0007-standards-baseline.md)                                   | Follow six software standards, self-assessed                                                                                 | Accepted |
| [0008](0008-database-in-the-repository.md)                           | The database structure lives in this repository                                                                              | Accepted |
| [0009](0009-deploy-lanes.md)                                         | Deploy lanes in the database, and a release train                                                                            | Accepted |
| [0010](0010-no-any.md)                                               | `any` is removed area by area and may not grow                                                                               | Accepted |
| [0011](0011-structure-limits.md)                                     | Limits on function size and on queries outside `data/`                                                                       | Accepted |
| [0012](0012-route-input.md)                                          | One way to read what callers send to a server route                                                                          | Accepted |
| [0013](0013-typed-texts-in-12-languages.md)                          | Texts people type are kept in 12 languages                                                                                   | Accepted |
| [0014](0014-one-refusal.md)                                          | One answer when a server route says no                                                                                       | Accepted |
| [0015](0015-modular-monolith.md)                                     | One application made of modules (modular monolith)                                                                           | Accepted |
| [0016](0016-database-changes-by-workflow.md)                         | A workflow applies merged database changes                                                                                   | Accepted |
| [0017](0017-sql-without-confirmation.md)                             | Threads run SQL through a script with its own key                                                                            | Accepted |
| [0018](0018-reading-direction.md)                                    | Styles say start and end, not left and right                                                                                 | Accepted |
| [0019](0019-starts-from-approved-orders.md)                          | ByKonsol starts from approved orders                                                                                         | Accepted |
| [0020](0020-approvals-that-can-be-trusted.md)                        | An approval counts when the ERP sent it or a second person checked it                                                        | Accepted |
| [0021](0021-shares-of-imports-are-approved.md)                       | Which import may have which part of an order is approved, never worked out from its use                                      | Accepted |
| [0022](0022-exceptions-and-exchange-rates.md)                        | An unconfirmed rule needs an approved exception, and money keeps both currencies                                             | Accepted |
| [0023](0023-work-roles.md)                                           | Work roles open customs, quality and finance to the people who do the work                                                   | Accepted |
| [0024](0024-legal-sources-have-a-status.md)                          | A legal source has a status and a history, and missing papers are a list of their own                                        | Accepted |
| [0025](0025-a-part-of-an-order-is-an-order.md)                       | A delivered part of an order in a zone is an order of its own                                                                | Accepted |
| [0026](0026-declared-goods-name-their-source.md)                     | Declared goods name their source, and a hold counts for what is still here                                                   | Accepted |
| [0027](0027-one-list-of-app-pages-on-the-brand-address.md)           | The brand address passes on the pages of the app, and nothing else                                                           | Accepted |
| [0028](0028-compliance-tests-live-beside-the-app.md)                 | The compliance tests live beside the app and never in the live database                                                      | Accepted |
| [0029](0029-machinery-needs-a-rule-before-it-comes-in.md)            | Machinery, tools and samples come in only under an approved rule                                                             | Accepted |
| [0030](0030-exchange-differences-under-a-rule-of-finance.md)         | An exchange difference is booked once, under a rule of Finance                                                               | Accepted |
| [0031](0031-big-yearly-reports-in-the-background.md)                 | The yearly report of a big factory is made in the background                                                                 | Accepted |
| [0032](0032-places-and-laws-come-from-a-named-source.md)             | Customs offices and readings of the law come from a named source                                                             | Accepted |
| [0033](0033-a-letter-decides-what-temporary-admission-discharges.md) | A letter of the Industrial Control Authority decides what temporary admission discharges                                     | Accepted |
| [0034](0034-material-bought-to-order-and-to-stock.md)                | Material is bought to order or to stock by quantity of an order line                                                         | Accepted |
| [0035](0035-an-export-is-settled-as-a-whole.md)                      | An import is settled in parts, an export only as a whole                                                                     | Accepted |
| [0036](0036-a-team-creates-the-shipment.md)                          | Purchasing or Sales creates the shipment, for one vendor or customer                                                         | Accepted |
| [0037](0037-logistics-plans-the-route.md)                            | The Logistics team plans the route of a shipment                                                                             | Accepted |
| [0038](0038-services-of-a-shipment.md)                               | The services of a shipment come from the Incoterm rules of its mode of transport                                             | Accepted |
| [0039](0039-a-tender-for-spot-quotes.md)                             | What no contract covers is tendered under a number of its own                                                                | Accepted |
| [0040](0040-providers-answer-in-the-portal.md)                       | Service providers answer a tender in the portal, complete and once                                                           | Accepted |
| [0041](0041-a-shipping-request-first.md)                             | Purchasing and Sales create a shipping request, not a shipment                                                               | Accepted |
| [0042](0042-the-comparison-is-approved.md)                           | The comparison of the quotes is approved, and the approval assigns the service provider                                      | Accepted |
| [0043](0043-corrections-to-the-plan.md)                              | The Incoterm belongs to the services, and the comparison to the tender                                                       | Accepted |
| [0044](0044-a-party-asks-for-its-orders.md)                          | A vendor or customer creates the shipping request itself                                                                     | Accepted |
| [0045](0045-trucks-are-the-equipment-of-dom.md)                      | At home the mode of transport is DOM or DEX, and the truck is its equipment                                                  | Accepted |
| [0046](0046-the-demo-resets-itself.md)                               | The demo goes back to its starting point every 48 hours                                                                      | Accepted |
| [0047](0047-fca-has-two-places.md)                                   | FCA is chosen as FCS or FCC                                                                                                  | Accepted |
| [0048](0048-facilities-of-the-other-side.md)                         | Goods leave a facility of the vendor and arrive at one of the customer                                                       | Accepted |
| [0049](0049-who-approves.md)                                         | Approvals go to the Logistics Director where there is one, else to the Logistics Manager                                     | Accepted |
| [0050](0050-the-tender-by-node.md)                                   | THE TENDER lists its services by node, and a rate can be a tariff                                                            | Accepted |
| [0051](0051-requests-loaded-on-a-shipment.md)                        | Shipping requests are loaded on a shipment, which then gets its number                                                       | Accepted |
| [0052](0052-foreign-or-local.md)                                     | A vendor or customer is either foreign (FIN, FOU) or local (LIN, LOU)                                                        | Accepted |
| [0053](0053-an-upgrade-in-four-steps.md)                             | An external organization becomes a Portal Customer in four steps                                                             | Accepted |
| [0054](0054-shipments-by-status.md)                                  | The page SHIPMENTS shows one status at a time                                                                                | Accepted |
| [0055](0055-the-journey-is-the-booking.md)                           | The journey of a shipment is the booking with its service provider                                                           | Accepted |
| [0056](0056-categories-of-each-organization-type.md)                 | Each organization type has its categories, and an external organization one or more of them                                  | Accepted |
| [0057](0057-uploaded-orders-are-approved.md)                         | An uploaded or typed order is an approved order                                                                              | Accepted |
| [0058](0058-every-table-sorts.md)                                    | Every table sorts, and its columns are dragged to their width                                                                | Accepted |
| [0059](0059-the-old-processes-are-deleted.md)                        | The four processes of before are deleted                                                                                     | Accepted |
| [0060](0060-master-categories-of-the-modes-of-transport.md)          | Each mode of transport belongs to a master category of Master Data                                                           | Accepted |
| [0061](0061-tariffs-and-contracted-rates.md)                         | A price is for a mode, a truck, a country or a product                                                                       | Accepted |
| [0062](0062-a-booking-until-the-goods-are-loaded.md)                 | STEP 4 runs from the ACID number to the approved drafts                                                                      | Accepted |
| [0063](0063-papers-are-read-not-kept.md)                             | The invoice and packing list of a request are read, not kept                                                                 | Accepted |
| [0064](0064-trailers-and-container-types.md)                         | DOM has an open and a closed trailer; FCL has ten container types                                                            | Accepted |
| [0065](0065-a-number-for-every-flow.md)                              | STEP 4 by flow: ACID, UCRD or a number of the app; at home the arrival has an hour                                           | Accepted |
| [0066](0066-every-card-starts-closed.md)                             | Every card starts closed, on every page and visit                                                                            | Accepted |
| [0067](0067-a-standard-tariff-for-fcl.md)                            | One standard tariff of demurrage and storage for every FCL import and export                                                 | Accepted |
| [0068](0068-orders-to-ship-by-week.md)                               | Orders with goods still to ship stand in front of the shipments, by week of readiness                                        | Accepted |
| [0069](0069-mainland-or-zone-behind-the-name.md)                     | The name of an external organization of the own country ends with (MNL), (FZN) or (EZN)                                      | Accepted |
| [0070](0070-a-truck-like-a-vessel.md)                                | A truck is known by its truck number and loading date, as a ship by vessel and voyage                                        | Accepted |
| [0071](0071-one-list-of-shipment-statuses.md)                        | The Portal Super Admin sets what leads to each status of a shipment                                                          | Accepted |
| [0072](0072-every-site-has-a-place.md)                               | Every site has a UN/LOCODE or a location of LOCATIONS & SITES                                                                | Accepted |
| [0073](0073-step-five-by-flow.md)                                    | STEP 5 is customs for FIN and FOU, unloading for LIN and loading for LOU                                                     | Accepted |
| [0074](0074-the-customs-file-of-a-shipment.md)                       | Every shipment that customs clears has a customs file: question, route, checklist, facts                                     | Accepted |
| [0075](0075-detention-after-the-port.md)                             | An import has demurrage in the port and detention after it, with one total of free days                                      | Accepted |
| [0076](0076-free-days-of-exports.md)                                 | An FCL export has 7 free days of storage and 10 of detention, each from its own day                                          | Accepted |
| [0077](0077-goods-under-customs-control.md)                          | A customs file keeps the goods that no module counts, until customs is settled                                               | Accepted |
| [0078](0078-the-super-admin-approves-anything.md)                    | The Portal Super Admin approves everything that waits for a second person                                                    | Accepted |
| [0079](0079-provider-portals.md)                                     | Forwarders, truckers and customs brokers have a portal for their jobs and invoices                                           | Accepted |
| [0080](0080-every-truck-and-container.md)                            | Every truck and container of a shipment has a line with the details of its type                                              | Accepted |
| [0081](0081-time-zone-of-each-user.md)                               | Dates and times are shown and typed in the zone of the person, by default of their country                                   | Accepted |
| [0082](0082-modules-of-an-organization.md)                           | Each logistics module has a switch of its own, Customs needs all four                                                        | Accepted |
| [0083](0083-company-profile.md)                                      | Main business, legal structure, capacities and registers of a company; one capacity on each FIN and FOU                      | Accepted |
| [0084](0084-places-decide-the-flow.md)                               | Mainland or zone of both sides decides FIN, FOU, LIN or LOU; the permit of the zone comes before the declaration             | Accepted |
| [0085](0085-stock-by-lot.md)                                         | Local goods come into stock with a GRN and lot numbers, and a local sale takes them out; one book of lots                    | Accepted |
| [0086](0086-returns-on-the-mainland.md)                              | A return takes the opposite flow and its goods from the first shipment, never more than that had                             | Accepted |
| [0087](0087-who-owns-which-data.md)                                  | Logistics owns the shipment and its papers, Customs confirms them and owns the declaration; a manager does both              | Accepted |
| [0088](0088-open-steps-and-permits.md)                               | Open steps are worked out from the data, and a permit has its holder, paper, days and exact goods                            | Accepted |
| [0089](0089-customs-rules-are-data-with-versions-and-approval.md)    | Customs rules are data with a source, versions and an approval; a missing fact or an unapproved rule never answers "allowed" | Accepted |
| [0090](0090-one-customs-file-for-each-shipment.md)                   | Every shipment has one customs file with its number and several declarations; it is released when everything in it is        | Accepted |
| [0091](0091-today-of-the-organization.md)                            | Today in a record is the day in the country of the organization, on the pages and in the database                            | Accepted |

Template: copy [`template.md`](template.md).
