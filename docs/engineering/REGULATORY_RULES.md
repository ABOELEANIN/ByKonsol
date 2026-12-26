# Rules of law in the app

Which rule is worked out where, and on what it stands. The register with the links is [REGULATORY_SOURCE_REGISTER.md](REGULATORY_SOURCE_REGISTER.md).
This page is no legal advice. "Confirmed" means that the owner of the app read the source and said so. What a specialist has to check is in the [review packs](REGULATORY_REVIEW_PACKS.md).

| Rule                                    | Numbers                                                                 | Kept in                                                     | Source                                                | State                                                           |
| --------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------- |
| Temporary admission, longest stay       | 18 months, at most 12 more                                              | `goods_services.entitlement_scheme`, `lot_period_extension` | Customs Law 207 of 2020, article 33                   | Confirmed                                                       |
| Machines released temporarily           | 2 % of the duty a month, 20 % a year; 1 % and 10 % for renewable energy | `cst.machine_rule`                                          | the same, article 34                                  | Confirmed                                                       |
| Drawback on materials                   | export within 18 months, at most 12 more                                | `goods_services.entitlement_scheme`                         | the same, article 36                                  | Confirmed                                                       |
| Goods exported again unchanged          | within one year of the payment                                          | `entitlement_scheme.return_months`                          | the same, article 37                                  | Confirmed                                                       |
| Duty back for goods refused for good    | within one year of the payment                                          | the same                                                    | the same, articles 37 and 62                          | **Open**                                                        |
| Additional charge                       | 1.5 % of the unpaid duty for each month or part of one                  | `cst.charge_rule`                                           | the same, articles 1 and 33                           | **Open**: two copies of the law agree, the Gazette was not read |
| VAT on the additional charge            | the rate of the rule, else that of the declaration line                 | `cst.charge_rule.vat_pct`                                   | none read                                             | **Open**                                                        |
| Who sets the shares of waste            | the body named by the minister                                          | the paper of each accepted figure                           | the same, articles 33 and 36; regulation, article 156 | **Open**                                                        |
| Industrial licence and register         | no number is worked out                                                 | `cst.ida_licence`                                           | Law 15 of 2017                                        | **Open**: a translation only                                    |
| Sale from a free zone                   | duty on the foreign parts                                               | `cst.valuation_rule`                                        | Investment Law 72 of 2017, article 40                 | Confirmed                                                       |
| Sale from an economic zone              | duty on the foreign parts, at most that on the product                  | `cst.valuation_rule`                                        | Law 83 of 2002, regulation, articles 20 and 21        | Confirmed                                                       |
| Qualified zones                         | 35 %; 11.7 %, since 1 January 2008 10.5 %                               | `cst.qiz_rule`                                              | trade.gov, protocol of 2004                           | Confirmed                                                       |
| Tolerance for foreign textile materials | by agreement, version, HS code and export day                           | `goods_services.origin_rule`                                | the protocol of each agreement                        | Agadir and the African free trade area **open**                 |
| Rates of export support                 | none in the app                                                         | `cst.support_rate`                                          | no decision found                                     | **Open**                                                        |

## How a rule changes

A rule has the days on which it counts. A new rule is a new row, the old one stays, and what was closed or approved keeps the numbers it had
(acceptance tests 47 and 76). No rate stands in the program code. A rule whose source nobody confirmed still works, but says that it is provisional, and
an approval that stands on it needs a reason.

A source that is disputed or superseded no longer counts as confirmed, and only a source compared with the official text can be signed
(test 71, `cst.fn_source_status`).
