# 0068. Orders with goods still to ship stand in front of the shipments, by week of readiness

- Status: Accepted
- Date: 2026-12-29

## Context

The page SHIPMENTS began with the shipping requests. Nobody saw there which approved orders still had to be shipped, or which of them were late. The owner asked for a tab 0_ORDERS with the orders of which nothing or
only a part is shipped, in five groups by their readiness day. No order had such a day.

## Decision

- `public.purchase_orders` and `public.sales_orders` have `ready_on`, one day for the whole order. It is entered in the order, in the Excel form, from a mapped report, by the ERP or in the tab itself. A file or a message
  without the field leaves the day as it is, and so does an empty cell of an upload.
- An order stands in 0_ORDERS while a line that may be shipped has a quantity that is on no shipping request and no shipment. From the request on, the goods are followed in the tabs 1 to 9.
- The groups count weeks, not days. A week starts on Saturday and ends on Thursday (`ops.fn_week_start`); a Friday belongs to the week that ended the day before. Today is the day in Cairo.

| Group           | Readiness day                         |
| --------------- | ------------------------------------- |
| DELAYED 2 WEEKS | In the week before last, or earlier   |
| DELAYED 1 WEEK  | Last week                             |
| READY           | This week                             |
| READY NEXT WEEK | Next week                             |
| NOT READY       | Later, or no readiness day is entered |

- `public.fn_orders_to_ship` counts the groups and gives the orders of one of them, 25 at a time, the earliest day first, without prices. The filters of the page work on them too.

## Other ways looked at

- **A day for each line.** More exact, but nobody has it in the orders today, and the owner groups orders and not lines. A line can get its own day later.

## Consequences

- Orders from before have no day and stand under NOT READY until somebody enters it.
- Lines that may not be shipped, such as goods without a type, do not hold an order in the tab. The page of the order lines says why.
