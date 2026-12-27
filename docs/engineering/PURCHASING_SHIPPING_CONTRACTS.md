# Orders, contracts, bills and the file of a shipment

Releases 29 and 33 (V7.0, sections 28 and 29). Tested in `tests/db/process/56_orders_and_files.sql`, `61_contracts_and_approvals.sql`,
`tests/unit/ordersAndFiles.test.ts` and `contractsAndApprovals.test.ts`.

```mermaid
flowchart LR
  O[Line of an approved order] --> C[Confirmed by the supplier] --> S[On shipments] --> R[Received at the site] --> Q[Refused for good]
  O --> I[Invoice of the supplier]
  S --> P[Price of the contract] --> B[Bill of the provider] --> L[Actual cost]
  B --> D[In dispute] --> A[Agreed amount] --> L
  S --> F[File closed]
```

## Where ByKonsol starts

Inbound with an approved purchase order for materials, outbound with an approved sales order for finished goods. Needs, offers, negotiation and the
approval of the order stay upstream ([ADR 0019](../adr/0019-starts-from-approved-orders.md)). The purchase requests of release 33 were taken out in
release 34, before anybody had used them.

## The quantities of an order line

On `/orders`, QUANTITIES. `public.fn_order_progress` works each number out; none is typed twice.

| Quantity           | Comes from                                                                                                        |
| ------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Confirmed          | `ops.order_confirmation`, several rows are a delivery schedule. One that counts no more is withdrawn, not removed |
| On shipments       | `ops.shipment_line`, without cancelled shipments. Never more than was ordered                                     |
| Received           | The lots of the declarations of these shipments, in the unit of the order line                                    |
| Short              | What was on the shipments of which goods came, less what came                                                     |
| Refused            | `cst.quality_rejection` with a final decision                                                                     |
| Billed             | Purchase invoices that name the line, or name the order and goods only this line has                              |
| Empty, with reason | Two lines of the same goods on one shipment, or units nobody compared. The app does not guess                     |

An order that is edited keeps its lines as the same records. Until release 28 they were deleted and written again, so an invoice lost its line. A line
that is on a shipment or confirmed cannot leave the order, become other goods or fall below that quantity, and such an order cannot be cancelled.

## Bought to order and bought to stock

MADE FOR on a line of a purchase order (`public.fn_order_made_for`, table `ops.made_for`) says how much of it is bought for which sales order lines. What
is not made for one is stock ([ADR 0034](../adr/0034-material-bought-to-order-and-to-stock.md)). `goods_services.take_lots` chooses the lots of an export:

1. What is kept for the sales order lines of the export declaration, on the imports of those purchase order lines.
2. Stock: hand-picked lots, then the nearest deadline, never what is still kept for another order. Where material was bought for the order and is not
   enough, this step needs TAKE THE REST FROM STOCK.

What is kept is what was bought for the order less what its exports used of these imports. A cancelled sales order keeps nothing. What is left over stays
kept until somebody lowers the quantity in MADE FOR, but not below what was used.

## Prices keep their history

- **Demurrage and storage** (`ops.tariff_line`): once a shipment uses a contract, other prices need the day they begin. An arrival before that day
  keeps the prices it had. The currency of a contract in use stays.
- **Prices of freight, clearance and others** (`ops.contract_price`): a price that costs or bills stand on is not written over or deleted. Another
  price begins after the last goods that came with it and names the one before (`previous_id`). A typing mistake is corrected by taking the costs back
  first.

## Prices in steps, taxes and service levels

- **Steps** (`ops.contract_price.steps`): other prices from a quantity on. EACH counts every price for its own part, ALL takes the price that was
  reached for the whole quantity. The least amount still holds. A price for a whole consignment has no steps.
- **Tax on top** (`tax_pct`): the bill then names its tax, and a tax that differs makes the bill differ. The tax is never part of the landed cost by itself.
- **Service levels** (`ops.contract_level`): at most so many days for so many of a hundred shipments. What happened is worked out from the shipments
  that used the contract: days from the declaration to the release, days of a container in the port, days after the planned arrival. Nothing ended yet
  means "Nothing to compare yet", not "kept".
- **Before a contract ends** the managers get a message, on the days set for last days, also without the customs module.

## Bills of service providers

`/landed-cost`, tab BILLS (`ops.service_bill`). The bill stands beside what the price of the contract gives on the day of the goods, less what was
billed for the same work before, so a second bill for the same work shows.

| State             | Cost of the goods      | Next                                      |
| ----------------- | ---------------------- | ----------------------------------------- |
| Fits the contract | The amount, at once    | Withdraw                                  |
| Differs           | None                   | A second person accepts it, or in dispute |
| In dispute        | None                   | Agreement with its paper, or accepted     |
| Agreed            | Only the agreed part   | Withdraw                                  |
| Withdrawn         | The cost is taken back | The number can be used again              |

Every step is a row in `ops.service_bill_event` that nobody can change.

## The file of a shipment

On the page of a shipment, for managers. `ops.fn_file_open` names what is open: steps, declarations, goods that did not come, containers that were not
returned, bills, customs settlements, refused goods without a decision. The file closes only when nothing is, and opens again with a reason. A closed
file takes no other goods of an order. Closing the file is not the end of the process: that one ends by itself with its last step.

## What it does not do

No bill is paid from the app, and no bill or confirmation is read from the system of a provider: a person enters them.
