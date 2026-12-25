# What the database lacked, and what it lacks

The audit before the programme is in [MASTER_AUDIT.md](MASTER_AUDIT.md). This page continues it for releases 19 to 27.

| Need                                              | Before                  | Now                                                                                                                                 |
| ------------------------------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Filing, loading and discharge of a declaration    | one office as text      | three places in `cst.declaration`, their changes in `cst.declaration_place_change`, the first imports in `cst.declaration_original` |
| Which place can do what                           | one flag                | offices, directions, codes and last day in `md.unl`                                                                                 |
| Refused goods                                     | nothing                 | `cst.quality_rejection`, `cst.return_export`, `cst.return_departure`                                                                |
| Figures of the Industrial Control Authority       | one share for each bill | `cst.norm` with layers, versions, days, factory and loss by kind                                                                    |
| What was really used                              | orders of a zone only   | `cst.making_order`, `cst.making_move` for every regime                                                                              |
| Disagreements with the authority                  | nothing                 | `cst.norm_dispute`, `cst.norm_dispute_event`                                                                                        |
| Industrial licence, capacity, needs and approvals | nothing                 | the `cst.ida_…` tables                                                                                                              |
| Obligations by kind of charge                     | totals of a declaration | `cst.obligation_move`                                                                                                               |
| Release for the local market                      | a movement of stock     | `cst.regime_move` with its new declaration                                                                                          |
| Fiscal years, yearly report, settlement           | nothing                 | `cst.fiscal_year`, `cst.yearly_report`, `cst.settlement` and their rows                                                             |
| Monthly charge and its VAT                        | nothing                 | `cst.charge_rule` with days and source                                                                                              |
| Landed cost after a settlement                    | the first cost only     | `cst.cost_adjustment` and its rows                                                                                                  |

## Still open

| Gap                                                  | Why it is open                                                                                                               |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Old declarations without POF, POL or POD             | none on the live app on 25 December 2026; one that turns up is shown in the list on the tab PLACES and filled in by a person |
| Forms of the authorities as data                     | no form was given or found                                                                                                   |
| The entry in the books as data                       | the accounting program is outside the app; its number is kept                                                                |
| Rates of export support, thresholds of local content | no official paper was read; the tables are there and empty                                                                   |
| Kinds of goods in a zone (machines, tools)           | not asked for by a user yet                                                                                                  |

Nothing is renamed or dropped in these releases. Every change only adds, so the app before each release still works with the database after it.
