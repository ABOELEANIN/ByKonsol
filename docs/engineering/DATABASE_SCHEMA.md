# Tables of the customs modules

Schema `cst`, 85 tables, made from the database after release 27. Every column with its type: run [`scripts/db-dictionary.sql`](../../scripts/db-dictionary.sql). Lots, recipes and
landed cost runs are in `goods_services`, shipments, contracts and orders in `ops` and `goods_services`, lists in `md`.

```mermaid
flowchart LR
  MD[md: places, units, currencies, HS codes] --> CST[cst: customs and industry]
  CORE[core: organizations and people] --> CST
  OPS[ops: shipments, contracts] --> CST
  CST --> GS[goods_services: lots, recipes, landed cost]
  CST --> AUDIT[audit: history of every change]
```

## Declarations and places

| Table                      | Columns | Holds                                                                                                                           |
| -------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `acid`                     | 15      | Egyptian ACID (Advance Cargo Information) numbers requested for import shipments                                                |
| `declaration`              | 30      | Customs declarations per shipment: country, direction, regime, office, broker, channel and status dates                         |
| `declaration_line`         | 17      | Lines of a customs declaration: item, HS code, origin, quantity, weights, value and preference                                  |
| `declaration_line_invoice` | 5       | Links declaration lines to commercial invoice lines with the quantity and value taken                                           |
| `declaration_original`     | 8       | The import declarations of goods that are exported again, with their number, port of filing and port of discharge as they were  |
| `declaration_place_change` | 9       | Earlier ports of filing, loading and discharge of a declaration that had already gone to customs, with the reason of the change |
| `declaration_tax`          | 9       | Duties and taxes per declaration line (type, base, rate, amount)                                                                |
| `place_setting`            | 10      | The places an organization uses for filing, loading or discharge                                                                |

## Paid duty, guarantees and claims

| Table                | Columns | Holds                                                                                                                                                                        |
| -------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `claim`              | 17      | Claims for duty back (DRW) and for export support (EDF)                                                                                                                      |
| `claim_event`        | 14      | The history of a claim: who did what, decisions (amount = approved, rejected), receipts and amounts written off                                                              |
| `claim_file`         | 13      | Papers of a customs claim                                                                                                                                                    |
| `claim_line`         | 10      | DRW: the import line whose paid duty is claimed back                                                                                                                         |
| `compliance_setting` | 4       | How an organization works with claims                                                                                                                                        |
| `guarantee`          | 17      | Guarantees given to customs for duty that is suspended                                                                                                                       |
| `guarantee_move`     | 13      | What was used, released and extended of a guarantee                                                                                                                          |
| `quality_rejection`  | 22      | FNL_QRR: goods of a lot that were refused for their quality: inspection, report, formal rejection, final refusal, quarantine, the supplier and the permission to return them |
| `regime_pair`        | 9       | May two regimes, claims or assessments use the same export? An answer in law needs a legal source; without one it is REVIEW                                                  |
| `return_departure`   | 6       | Proof that goods which were exported again really left the country, such as a bill of lading or a sailing report                                                             |
| `return_export`      | 9       | Imported goods that left the country again unchanged: the export line, why the duty comes back, and the paper of customs on their identity                                   |
| `support_programme`  | 12      | Export support programmes: which exports count, by when to apply, and the most an organization can get                                                                       |
| `support_rate`       | 5       | Rates of a support programme                                                                                                                                                 |

## Custody and zones

| Table                   | Columns | Holds                                                                                                                          |
| ----------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `component_certificate` | 30      | What a product made in a zone consists of                                                                                      |
| `component_line`        | 10      | Parts of a product                                                                                                             |
| `component_tax`         | 9       | Taxes beside the duty on a component certificate, in the order in which they are worked out                                    |
| `custody_count`         | 16      | What was found on the shelf at the end of a period                                                                             |
| `custody_period`        | 13      | A period of goods in customs custody under one regime                                                                          |
| `valuation_rule`        | 12      | On which value customs works out the duty when goods made in a zone are sold in the country                                    |
| `zone_licence`          | 14      | The licence of an organization in a free or economic zone: approved activity, supervising customs office and the days it holds |
| `zone_licence_goods`    | 3       | Goods that a licence names                                                                                                     |
| `zone_move`             | 14      | Movements inside a zone, never changed: a mistake is taken back by a second row                                                |
| `zone_order`            | 18      | One batch made in a zone                                                                                                       |

## Industrial control

| Table                | Columns | Holds                                                                                                                                                                          |
| -------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `bom_use`            | 8       | Which version of a bill of material counts for engineering, manufacturing, costing, customs and origin                                                                         |
| `loss_kind`          | 5       | Where material goes in production beside the product                                                                                                                           |
| `loss_treatment`     | 17      | How a kind of loss is treated in stock, in cost and by customs: once as the organization sees it, once as the authority accepted it (party ICA, which needs its paper)         |
| `making_move`        | 16      | What happened to the material of a production order, never changed: a mistake is taken back by a second row                                                                    |
| `making_order`       | 18      | A production order of a factory outside a free or economic zone, as it really went                                                                                             |
| `norm`               | 34      | How much material a product uses, in three layers that never overwrite each other: STANDARD of the organization, SUBMITTED to the Industrial Control Authority, ACCEPTED by it |
| `norm_dispute`       | 16      | One row for each material on which the submitted and the accepted figures differ                                                                                               |
| `norm_dispute_event` | 9       | What was done about a disagreement                                                                                                                                             |
| `norm_line`          | 15      | Material of a product                                                                                                                                                          |
| `paper`              | 14      | Papers that prove a record of customs                                                                                                                                          |

## Industrial development

| Table              | Columns | Holds                                                                                                                                                                    |
| ------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ida_capacity`     | 10      | Yearly capacity in units of the registered product                                                                                                                       |
| `ida_content`      | 35      | Local content of a product                                                                                                                                               |
| `ida_content_line` | 16      | Components, services and own manufacturing of a product                                                                                                                  |
| `ida_event`        | 11      | Inspections, letters and requests of the Industrial Development Authority, with the day by which an answer is due                                                        |
| `ida_licence`      | 22      | Operating licence, industrial register, commercial, tax and customs register of a factory, and approvals for lines, machines, inputs and invoices                        |
| `ida_line`         | 9       | A production line of a factory                                                                                                                                           |
| `ida_need`         | 28      | What a factory needs to import, in three layers that never overwrite each other: INTERNAL requirement, SUBMITTED to the Industrial Development Authority, APPROVED by it |
| `ida_need_line`    | 19      | Material of a requirement                                                                                                                                                |
| `ida_product`      | 12      | A product as it is written in the industrial register                                                                                                                    |
| `ida_product_code` | 5       | Which goods, pack sizes included, are a registered product                                                                                                               |
| `ida_take`         | 10      | A quantity taken from an approval on its way: reserved for a purchase, shipped, on an import declaration, used                                                           |
| `ida_take_move`    | 11      | Every step of a quantity taken from an approval                                                                                                                          |

## Obligations and changes of regime

| Table                  | Columns | Holds                                                                                                                                                                                                                  |
| ---------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `machine_extension`    | 11      | Each time customs lets a machine stay longer                                                                                                                                                                           |
| `machine_payment`      | 10      | Charges paid for a machine, as the receipts of customs say                                                                                                                                                             |
| `machine_rule`         | 8       | Charge for machinery released temporarily: a share of its duty for each month or part of a month, and the most in a year                                                                                               |
| `machine_stay`         | 17      | A machine that is in the country under a temporary release: its import line, and how and when it left that state                                                                                                       |
| `obligation_move`      | 20      | The ledger of customs obligations: every increase, payment, reduction, exemption, deferral, dispute, discharge and reversal of one kind of charge on one import line                                                   |
| `obligation_treatment` | 11      | For each kind of charge: into the cost of the goods, an expense, to be claimed back, or only noted; whether it comes back; the account; and what this stands on                                                        |
| `regime_move`          | 25      | Goods under temporary admission, in a free or economic zone, or a temporary import, that are released for good: the approval of the authority, the new declaration with duty and VAT in force, credits, and two people |

## Years and settlements

| Table                | Columns | Holds                                                                                                                                                                                                             |
| -------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `charge_rule`        | 12      | The additional charge of customs for each month: its rate, from which day it counts, what a part of a month counts, and the VAT on it                                                                             |
| `fiscal_event`       | 9       | Who closed or reopened a period or a year, when and why                                                                                                                                                           |
| `fiscal_period`      | 10      | Accounting periods, periods of reports to customs, and adjustment periods                                                                                                                                         |
| `fiscal_year`        | 12      | The fiscal years of an organization, also ones that do not begin in January                                                                                                                                       |
| `settlement`         | 34      | What has to be settled with customs on one line of one import declaration: the duty itself, the charge for each month since the declaration was registered, and the VAT on that charge, each an amount of its own |
| `settlement_amount`  | 8       | The amounts of a settlement as they were calculated, sent and assessed                                                                                                                                            |
| `settlement_event`   | 9       | Every step of a settlement: who did what, when, with which paper                                                                                                                                                  |
| `settlement_payment` | 14      | What was paid on a settlement, each part apart                                                                                                                                                                    |
| `yearly_line`        | 35      | One product, material, stage and lot in a yearly report: what came in, what was used, what the authority accepts, and the duty on what is too much                                                                |
| `yearly_report`      | 10      | The yearly reconciliation of material as it was on the day it was prepared                                                                                                                                        |
| `yearly_step`        | 11      | The reviews of a yearly report, its approval, and what customs and Finance did with it                                                                                                                            |

## Landed cost

| Table                   | Columns | Holds                                                                                                                                          |
| ----------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `cost_adjustment`       | 21      | What a settlement, a reassessment or a refund of customs changes in the landed cost of one import line                                         |
| `cost_adjustment_event` | 9       | Every step of an adjustment: who did what, when, and with which evidence                                                                       |
| `cost_adjustment_lot`   | 21      | The landed cost of a lot before and after an adjustment, and where its material is: in stock, in work, in products, sold, exported or scrapped |
| `cost_adjustment_part`  | 7       | Each amount of an adjustment with the treatment that Finance had set on that day                                                               |

## Origin and qualified zones

| Table               | Columns | Holds                                                                                                                    |
| ------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------ |
| `origin_proof`      | 24      | A paper on the origin of goods: given with an export (ISSUED) or received with an import (RECEIVED)                      |
| `origin_proof_line` | 9       | Goods on a proof of origin                                                                                               |
| `qiz_check`         | 8       | Each question of an export is answered by a person, with what the answer stands on                                       |
| `qiz_entry`         | 24      | An export of the period (partner = buyer), or a purchase or processing cost whose content may count (partner = supplier) |
| `qiz_facility`      | 11      | A factory in a qualified industrial zone                                                                                 |
| `qiz_period`        | 14      | A period of one factory                                                                                                  |
| `qiz_rule`          | 10      | A share of the export value that a period needs at least                                                                 |

## Sources of law

| Table        | Columns | Holds                                                                                               |
| ------------ | ------- | --------------------------------------------------------------------------------------------------- |
| `reg_source` | 17      | Where each customs rule comes from: law, article, what it says, and whether a person has checked it |

## Other

| Table                  | Columns | Holds                                                                                                                      |
| ---------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------- |
| `last_day_notice`      | 7       | Messages that were sent before a last day, once for each step: step 7 = seven days before or less, -1 = the day has passed |
| `rejection_settlement` | 12      | What the supplier gave back, replacement goods, return freight, stock taken out and VAT corrected for refused goods        |

## The same in every table

- `tenant_id` with an index, row level security: the organization reads its own rows, and only managers whose modules are on.
- Nobody writes directly. Functions in `public` check who calls, the module, the state and the amounts, then write.
- `audit.fn_attach` keeps every change with who and when. Ledgers and event tables refuse a change or a delete.
- Money and quantities are `numeric`, never a floating number. A date is a `date`, a moment a `timestamptz`.
- An amount that is worked out from rows is not stored beside them, except in what was approved: that keeps the numbers of its day.
