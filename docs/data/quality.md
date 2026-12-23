# Data quality rules and score

ISO/IEC 25012 (data quality model) and ISO 8000-8/-110 (master data quality). Version 1, 2026-12-21.

## Characteristics measured

| ISO/IEC 25012 characteristic | How ByKonsol measures it                                               |
| ---------------------------- | ---------------------------------------------------------------------- |
| Completeness                 | Share of records with every required field filled (rules below)        |
| Uniqueness (consistency)     | Share of records without a same-name twin in the same portal customer  |
| Accuracy / validity          | Share of codes that exist in master data (country, currency, HS, unit) |
| Currentness                  | Share of open records changed in the last 90 days                      |
| Traceability                 | Share of business tables with change logging on                        |

## Rules per master record

| Record                                            | Required for a complete record                                                  |
| ------------------------------------------------- | ------------------------------------------------------------------------------- |
| Organization (`core.organizations`)               | legal name (EN), country, at least one identifier, at least one location        |
| Partner terms (`core.organization_partner_roles`) | currency, payment terms, Incoterm                                               |
| Item (`goods_services.goods_services`)            | code, English name not a placeholder ("CHK ITM"), type, unit, HS code for goods |
| Purchase / sales order line                       | item, quantity, unit, price                                                     |
| Declaration line (`cst.declaration_line`)         | HS code, origin country, quantity, customs value                                |

## Where a field counts

Since 2026-12-21 a rule counts only the rows where the field applies:

- Incoterm: customers and vendors only.
- Payment terms: every partner role except banks, embassies, authorities and NGOs.
- HS code: every item except semi-finished items that are not sold. Services pass.
- Identifier: every organization except those that are only an embassy, authority or NGO.
- Change logging: all tables in `core`, `item`, `ops` and `cst`. Four job and history tables stay without it.

Scores measured before that date used all rows, so they are not directly comparable.

## Defaults and corrections

- Currency: a partner role without a currency got a default by country on 2026-12-22: EGP for Egypt, SAR for Saudi Arabia, AED for the UAE, LYD for Libya, EUR for euro countries and USD for the rest. `details.CUR_SOURCE` marks it as a default, not an agreed currency.
- English item names: where the English name contradicted the Arabic name, the Arabic name is the reference. The translation job makes the other languages again from the corrected name.

## Score

A nightly job computes each rule per portal customer and stores the result, so the trend can be shown. The score of a table is the share of rows that pass all its rules (0-100). Portal Admins see all portal customers; a portal customer's LD/LM sees its own.
