# How numbers are worked out

One place for each formula. Money is rounded half away from zero to 2 places, once, at the end of a line. Quantities keep 10 places.

| Number                   | Formula                                                                                 | Where                       | Tests              |
| ------------------------ | --------------------------------------------------------------------------------------- | --------------------------- | ------------------ |
| Duty                     | customs value × rate                                                                    | `cst.declaration_tax`       | 1                  |
| VAT at the import        | (value + duty) × rate                                                                   | the same                    | 1                  |
| Drawback                 | duty paid × quantity in released exports / quantity of the line                         | `cst.fn_drawback`           | 3, 4               |
| Refund for refused goods | duty paid × quantity that left / quantity of the line                                   | `cst.fn_returns`            | 13                 |
| Discharged               | suspended duty × part that left                                                         | `cst.fn_line_settled`       | 5                  |
| Charge for a machine     | duty × rate × started months, at most the limit of each year                            | `cst.fn_machine_share`      | 10                 |
| Gross from net           | net × (1 + loss), or net / (1 − loss)                                                   | `cst.fn_norm_amounts`       | 24, 25, 29         |
| Need                     | production × gross, through all levels                                                  | `cst.fn_norm_need`          | 20                 |
| Too much                 | max(0, real − accepted), by product and lot                                             | `cst.fn_year_rows`          | 26, 54, 55, 56, 58 |
| Months                   | `cst.fn_months`: the end of a month is a month                                          | `cst.fn_months`             | 69 to 74           |
| Additional charge        | unpaid duty × 1.5 % × months                                                            | `cst.fn_settlement_calc`    | 69 to 76           |
| VAT on it                | charge × rate                                                                           | the same                    | 77 to 81           |
| Local content            | see [LOCAL_CONTENT_ENGINE.md](LOCAL_CONTENT_ENGINE.md)                                  | `cst.ida_content`           | 33, 35             |
| Origin                   | see [CUSTOMS_COMPLIANCE_ENGINE.md](CUSTOMS_COMPLIANCE_ENGINE.md#which-tolerance-counts) | `public.fn_coo_compare`     | 41                 |
| Qualified zone           | content with evidence / exports, compared before rounding                               | `cst.qiz_rule`              | 40                 |
| Export support           | value × rate + added − taken off, each with its rule                                    | `public.fn_rcv_claim_save`  | 37                 |
| To receive               | approved − received − written off                                                       | `cst.fn_claim_money`        | 38                 |
| Landed cost              | goods + costs in the stock + duty paid − duty that came back                            | `cst.fn_lot_cost`           | 42                 |
| Division                 | by value, weight, volume, containers … to the cent                                      | `goods_services.landed_run` | 43, 45             |
| Container days           | days after the free ones × price, each container by itself                              | `ops.fn_unit_days`          | 44                 |

A number that cannot be worked out is empty, and the page says what is missing. It is never 0 and never a guess.
