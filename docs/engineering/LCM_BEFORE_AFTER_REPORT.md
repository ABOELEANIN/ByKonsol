# The report before and after

"Customs settlement and landed cost before-and-after adjustment report", from `/customs/cost-adjustments`, on paper and as a file
(`src/features/adjustments/lib/report.ts`). One report for one import line.

| Part                     | Holds                                                                                                                                                    |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What it is about         | organization, factory, year, regime, declaration and line, registration, POF, POD, shipment, order, invoice, supplier, goods, HS code, currency and rate |
| The cost as it was first | value, other costs, expenses, landed cost and cost of one unit of each lot, with the day it was kept                                                     |
| Values at customs        | quantity, customs value, duty, VAT                                                                                                                       |
| What was used            | imported, used, accepted, too much                                                                                                                       |
| The settlement           | each amount with rate, first day and months                                                                                                              |
| Before and after         | first cost, earlier adjustments, this one, new cost, new cost of one unit                                                                                |
| Where it went            | stock, work, products, sold, exported, scrapped                                                                                                          |
| Steps                    | who prepared, reviewed, approved and acknowledged it, when, with which letter                                                                            |

Amounts of two currencies are never added. What is not known is empty, not 0.
