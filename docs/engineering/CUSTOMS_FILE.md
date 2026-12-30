# The customs file: coverage, rules and way back

What the page `/customs/files` covers of the Egyptian customs scenarios, and what it does not. Decision: [ADR 0074](../adr/0074-the-customs-file-of-a-shipment.md). The same as data:
[customs-files.json](customs-files.json). Tables: [dictionary](../data/dictionary.md).

> **Not for live filing.** The app sends nothing to customs, signs nothing and gives no official number. The rules were read from public pages by an AI assistant and **no lawyer or customs
> broker has approved them**. The codes (IM01, EX03 ...) belong to this app and are no codes of the authority.

## Where it stands

| Part                                                                                                               | State                                                                |
| ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| Opened by the end of STEP 4 of FIN, or when FOU goods are ready to be cleared for export, never without a shipment | Built, tested                                                        |
| First question, routes that fit with reason and source, no silent ordinary release                                 | Built, tested                                                        |
| Legal review when nothing fits; a second person agrees, says ready and closes                                      | Built, tested                                                        |
| Checklist of the route, papers with a last valid day, split into parts                                             | Built, tested                                                        |
| What customs did, written down by a person with its proof; holds; packages that did not leave                      | Built, tested                                                        |
| Way to the twelve compliance modules                                                                               | Built: links to the modules that apply                               |
| Quantities of a route                                                                                              | In the module for LEDGER, in the customs file for COUNT              |
| Money of a route                                                                                                   | In the modules, for the routes marked LEDGER only                    |
| Sending to Nafeza, answers of the authorities, payment                                                             | Not built, not simulated: no official interface was given            |
| Duty and tax amounts                                                                                               | Not calculated by the file. What is not known stays open, never zero |

## Routes

**LEDGER**: the file, and a module that keeps quantities and money. **COUNT**: the file keeps the quantities itself, on its tab GOODS ([ADR 0077](../adr/0077-goods-under-customs-control.md)); it keeps no money.

| Code  | Route                                                                | Coverage                                                      | Modules                      | Sources                            |
| ----- | -------------------------------------------------------------------- | ------------------------------------------------------------- | ---------------------------- | ---------------------------------- |
| IM01  | Final import                                                         | LEDGER                                                        | LCM, COO, FNL                | EG-DECLARATION, EG-PAYMENT         |
| IM02  | Import with full or partial relief                                   | COUNT                                                         | LCM, COO, FNL                | EG-EXEMPTION, EG-DECLARATION       |
| IM03  | Temporary admission for production                                   | LEDGER                                                        | LCM, TAD, ICA, IDA           | EG-TEMP-ADMISSION, EG-DECLARATION  |
| IM04  | Temporary release                                                    | LEDGER                                                        | LCM, TMP                     | EG-TEMP-RELEASE                    |
| IM05  | Paid duty with a later refund (drawback)                             | LEDGER                                                        | LCM, DRW, ICA, IDA           | EG-DRAWBACK, EG-DECLARATION        |
| IM06  | Return of an export                                                  | COUNT                                                         | LCM                          | EG-RETURNED-EXPORT                 |
| IM07  | Return after a temporary export                                      | COUNT                                                         | LCM                          | EG-TEMP-EXPORT                     |
| IM08  | Entry into a customs warehouse                                       | COUNT                                                         | LCM                          | EG-WAREHOUSE                       |
| IM09  | From abroad to a free zone                                           | LEDGER                                                        | LCM, FZN, ICA                | EG-FREE-ZONE                       |
| IM10  | From a free zone to the mainland                                     | LEDGER                                                        | LCM, COO, FZN                | EG-FREE-ZONE, EG-DECLARATION       |
| IM11  | From abroad to an economic zone                                      | LEDGER                                                        | LCM, EZN, ICA                | EG-ECONOMIC-ZONE                   |
| IM12  | From an economic zone to the mainland                                | LEDGER                                                        | LCM, COO, EZN                | EG-ECONOMIC-ZONE, EG-DECLARATION   |
| IM13  | Supply of a duty-free shop                                           | COUNT                                                         | LCM                          | EG-DUTY-FREE                       |
| IM14  | Release for the local market after a special regime                  | LEDGER                                                        | TAD, TMP                     | EG-TEMP-ADMISSION, EG-TEMP-RELEASE |
| EX01  | Final export                                                         | LEDGER                                                        | EDF, QIZ, COO                | EG-DECLARATION, EG-EXPORT-SYSTEM   |
| EX02  | Temporary export, returned unchanged                                 | COUNT                                                         | —                            | EG-TEMP-EXPORT                     |
| EX03  | Temporary export for repair or processing                            | COUNT                                                         | —                            | EG-TEMP-EXPORT                     |
| EX04  | Re-export of goods not released or refused                           | COUNT                                                         | —                            | EG-REJECTED                        |
| EX05  | Return abroad after a final import                                   | LEDGER                                                        | FNL                          | EG-REFUND-UNUSED                   |
| EX06  | Re-export after a temporary release                                  | LEDGER                                                        | TMP                          | EG-TEMP-RELEASE                    |
| EX07  | Export of goods made under temporary admission                       | LEDGER                                                        | EDF, QIZ, COO, TAD, ICA, IDA | EG-TEMP-ADMISSION                  |
| EX08  | Export with a duty refund (drawback)                                 | LEDGER                                                        | EDF, QIZ, COO, DRW, ICA, IDA | EG-DRAWBACK                        |
| EX09  | Re-export from a customs warehouse                                   | COUNT                                                         | —                            | EG-WAREHOUSE, EG-TRANSIT           |
| EX10  | From a free zone to abroad                                           | LEDGER                                                        | QIZ, COO, FZN, ICA           | EG-FREE-ZONE                       |
| EX11  | From the mainland to a free zone                                     | COUNT                                                         | FZN                          | EG-FREE-ZONE                       |
| EX12  | From an economic zone to abroad                                      | LEDGER                                                        | QIZ, COO, EZN, ICA           | EG-ECONOMIC-ZONE                   |
| EX13  | From the mainland to an economic zone                                | COUNT                                                         | EZN                          | EG-ECONOMIC-ZONE                   |
| EX14  | Stores for ships or aircraft and duty-free goods                     | COUNT                                                         | —                            | EG-DUTY-FREE                       |
| EX15  | Temporary export that stays abroad for good                          | COUNT                                                         | —                            | EG-TEMP-EXPORT                     |
| TR01  | Direct transit or transshipment                                      | COUNT                                                         | —                            | EG-TRANSIT                         |
| TR02  | Indirect transit                                                     | COUNT                                                         | —                            | EG-TRANSIT                         |
| TR03  | Move between two places of customs                                   | COUNT                                                         | —                            | EG-TRANSIT                         |
| TR04  | Move between warehouses, projects or zones                           | COUNT                                                         | FZN, EZN                     | EG-FREE-ZONE, EG-WAREHOUSE         |
| ST01  | Temporary storage                                                    | COUNT                                                         | —                            | EG-TEMP-STORAGE                    |
| CH01  | Mode of transport: sea, air, land, rail                              | PARTLY: the mode comes from the shipment, no rules of its own | —                            | —                                  |
| CH02  | Courier, post, e-commerce and baggage                                | NONE: not built                                               | —                            | —                                  |
| CH03  | Advance clearance, conditional release and checks after release      | NONE: not built                                               | —                            | —                                  |
| CH04  | Special goods: vehicles, petroleum, food, dangerous goods, medicines | NONE: not built                                               | —                            | —                                  |
| EXC01 | Abandonment, destruction, seizure, auction, loss or damage           | NONE: not built                                               | —                            | —                                  |

## Goods under customs control

For the 18 routes marked COUNT, and for goods of a final export that come back. Tables `cst.file_account` (the rules below), `cst.file_lot` (the goods), `cst.file_move` (what happened, never changed).

| Route | Puts goods under control                    | Who can take them over                                           | What else ends the control                               |
| ----- | ------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------- |
| EX01  | only goods of a declaration outside the app | IM06                                                             | —                                                        |
| IM02  | yes                                         | EX01, EX05                                                       | duty and taxes paid, ended by customs                    |
| IM06  | no, it takes goods over                     | —                                                                | —                                                        |
| IM07  | no, it takes goods over                     | —                                                                | —                                                        |
| IM08  | yes                                         | IM01, IM02, IM03, IM04, IM05, IM09, IM11, IM13, EX09, EX14, TR04 | duty and taxes paid, ended by customs                    |
| IM13  | yes                                         | EX14                                                             | sold in the shop, duty and taxes paid, ended by customs  |
| EX02  | yes                                         | IM07, EX15                                                       | ended by customs                                         |
| EX03  | yes                                         | IM07, EX15                                                       | ended by customs                                         |
| EX04  | no, it takes goods over                     | —                                                                | —                                                        |
| EX09  | no, it takes goods over                     | —                                                                | —                                                        |
| EX11  | yes                                         | —                                                                | arrival confirmed, duty and taxes paid, ended by customs |
| EX13  | yes                                         | —                                                                | arrival confirmed, duty and taxes paid, ended by customs |
| EX14  | yes                                         | —                                                                | arrival confirmed, duty and taxes paid, ended by customs |
| EX15  | no, it takes goods over                     | —                                                                | —                                                        |
| TR01  | yes                                         | —                                                                | arrival confirmed, duty and taxes paid, ended by customs |
| TR02  | yes                                         | —                                                                | arrival confirmed, duty and taxes paid, ended by customs |
| TR03  | yes                                         | —                                                                | arrival confirmed, duty and taxes paid, ended by customs |
| TR04  | yes                                         | —                                                                | arrival confirmed, duty and taxes paid, ended by customs |
| ST01  | yes                                         | IM01, IM02, IM03, IM04, IM05, IM08, IM09, IM11, IM13, EX04, TR03 | duty and taxes paid, ended by customs                    |

- Open is the quantity less every movement that counts. More than what is open cannot be taken, also when two people try at the same moment.
- A route that takes goods over cannot be released before it names them. A file cannot be closed while its goods are open.
- Goods that leave a warehouse, store or shop later get a next file of the same shipment: the button on the tab GOODS of the released file.
- The last day is the one customs gave, typed from its paper. The app works out no period, no duty and no conversion of units: duty and taxes show "Pending verification".
- Goods of a declaration from outside the app are written down once, with its number and line.
- The page `/customs/files`, tab UNDER CUSTOMS CONTROL, lists what is open, the nearest last day first.

## Which purpose goes with which route

A allowed, C allowed on conditions, ? pending verification (a second person decides after a legal review), · made for another purpose. Transit, transfers and storage (TR, ST) have no
purpose in the texts that were read: every purpose waits for a review.

### Import

| Purpose                                                      | IM01 | IM02 | IM03 | IM04 | IM05 | IM06 | IM07 | IM08 | IM09 | IM10 | IM11 | IM12 | IM13 | IM14 |
| ------------------------------------------------------------ | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- |
| IP01 Resale or trading                                       | A    | C    | ?    | ·    | ?    | ·    | ·    | C    | C    | C    | C    | C    | C    | C    |
| IP02 Production inputs                                       | A    | C    | C    | ·    | C    | ·    | ·    | C    | C    | C    | C    | C    | ·    | C    |
| IP03 Own business use                                        | A    | C    | ·    | C    | ?    | ·    | ·    | C    | C    | C    | C    | C    | ·    | C    |
| IP04 Personal use                                            | C    | C    | ·    | C    | ·    | ·    | C    | ?    | ·    | ?    | ·    | ?    | ·    | ?    |
| IP05 Government or public project                            | A    | C    | ?    | C    | ?    | ·    | ·    | C    | ?    | C    | ?    | C    | ·    | C    |
| IP06 Gifts, grants, donations and aid                        | C    | C    | ?    | ?    | ·    | ·    | ·    | ?    | ?    | ?    | ?    | ?    | ·    | ?    |
| IP07 Samples, exhibitions and professional equipment         | C    | C    | ·    | C    | ·    | ·    | C    | C    | ?    | ?    | ?    | ?    | ·    | C    |
| IP08 Repair, testing, warranty and replacement               | C    | ?    | ·    | C    | ·    | ?    | C    | ?    | ?    | ?    | ?    | ?    | ·    | C    |
| IP09 Returned exports and goods back from a temporary export | C    | ?    | ·    | ·    | ·    | C    | C    | ?    | ?    | ?    | ?    | ?    | ·    | ·    |
| IP10 Processing for a foreign principal                      | ?    | ·    | C    | ·    | C    | ·    | ·    | ?    | C    | C    | C    | C    | ·    | C    |
| IP11 Leasing, project machinery and temporary operation      | C    | C    | ·    | C    | ·    | ·    | ·    | C    | C    | C    | C    | C    | ·    | C    |
| IP12 Diplomatic or international beneficiary                 | C    | C    | ·    | C    | ·    | ·    | C    | ?    | ·    | ·    | ·    | ·    | ?    | ?    |

### Export

| Purpose                                                     | EX01 | EX02 | EX03 | EX04 | EX05 | EX06 | EX07 | EX08 | EX09 | EX10 | EX11 | EX12 | EX13 | EX14 | EX15 |
| ----------------------------------------------------------- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- |
| EP01 Sale by the manufacturer                               | A    | ·    | ·    | ·    | ·    | ·    | C    | C    | ?    | C    | C    | C    | C    | C    | ·    |
| EP02 Sale by a trader                                       | A    | ·    | ·    | ·    | ·    | ·    | ?    | ?    | C    | C    | C    | C    | C    | C    | ·    |
| EP03 Supply without a sale                                  | C    | C    | ·    | ·    | ·    | ·    | ?    | ?    | ?    | ?    | ?    | ?    | ?    | ?    | ·    |
| EP04 Temporary use abroad                                   | ·    | C    | ·    | ·    | ·    | C    | ·    | ·    | ?    | ?    | ·    | ?    | ·    | ·    | C    |
| EP05 Repair, testing or processing abroad                   | ·    | ?    | C    | ·    | ·    | ?    | ·    | ·    | ?    | ?    | ?    | ?    | ?    | ·    | C    |
| EP06 Return to the supplier or onward sale of foreign goods | ?    | ·    | ·    | C    | C    | C    | ?    | ?    | C    | C    | ·    | C    | ·    | ·    | ·    |
| EP07 Manufacture for export                                 | C    | ·    | ?    | ·    | ·    | ·    | C    | C    | ?    | C    | C    | C    | C    | C    | ·    |
| EP08 Supplies to ships or aircraft                          | ?    | ·    | ·    | ·    | ·    | ·    | ?    | ?    | ?    | ?    | ·    | ?    | ·    | C    | ·    |
| EP09 Personal, diplomatic or government goods               | C    | C    | ·    | ·    | ·    | C    | ·    | ·    | ·    | ?    | ·    | ?    | ·    | ?    | ?    |
| EP10 Supply to a zone or a customs-controlled place         | ·    | ·    | ·    | ·    | ·    | ·    | ?    | ?    | ?    | ·    | C    | ·    | C    | C    | ·    |

## The way of a file

```mermaid
flowchart TD
  A[STEP 4 of FIN ends, or FOU goods are ready to be cleared for export] --> B[Customs file opens]
  B --> C{Where are the goods, where do they go, what happens to them?}
  C -->|routes fit| D[A person takes a route and a purpose]
  C -->|nothing fits| E[Legal review by a second person]
  D -->|allowed, on conditions| F[Checklist]
  D -->|pending| E
  E -->|agreed| F
  E -->|refused| C
  F --> G[A second person: ready for the declaration]
  G --> H[Declaration sent, by the broker outside the app]
  H --> I[Registered] --> J[Inspected, assessed] --> K[Released] --> M[Left customs] --> N[File closed]
  J -. held by an authority .-> J
  D --> O[Modules that apply: LCM EDF QIZ COO DRW TAD FZN EZN TMP ICA IDA FNL]
```

```mermaid
flowchart TD
  A["انتهاء الخطوة 4 من FIN أو FOU"] --> B["يُفتح ملف الجمارك"]
  B --> C{"أين البضائع الآن، وإلى أين تذهب، وماذا سيحدث لها؟"}
  C -->|"توجد مسارات مناسبة"| D["يختار شخص المسار والغرض"]
  C -->|"لا يوجد مسار مناسب"| E["مراجعة قانونية من شخص ثانٍ"]
  D -->|"مسموح أو بشروط"| F["قائمة المراجعة"]
  D -->|"في انتظار التحقق"| E
  E -->|"موافقة"| F
  E -->|"رفض"| C
  F --> G["شخص ثانٍ: جاهز للبيان الجمركي"]
  G --> H["يرسل المستخلص البيان خارج التطبيق"]
  H --> I["مسجل لدى الجمارك"] --> J["المعاينة وتحديد الضريبة"] --> K["الإفراج"] --> M["خروج البضائع"] --> N["إغلاق الملف"]
  J -. "احتجاز لدى جهة رقابية" .-> J
  D --> O["الوحدات المنطبقة: LCM EDF QIZ COO DRW TAD FZN EZN TMP ICA IDA FNL"]
```

## Checklist steps

| Code        | What                                                           | Kind  | Stage                  | Only when                                                                                                               | Who            | Source             |
| ----------- | -------------------------------------------------------------- | ----- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------- | -------------- | ------------------ |
| PARTY       | Check the registration of the importer or exporter             | task  | Before the declaration | —                                                                                                                       | Logistics      | —                  |
| MANDATE     | Mandate of the customs broker                                  | paper | Before the declaration | Needed when a broker files the declaration.                                                                             | Logistics      | —                  |
| INVOICE     | Commercial invoice, or a paper that shows the value            | paper | Before the declaration | —                                                                                                                       | Logistics      | EG-DECLARATION     |
| PACKING     | Packing list                                                   | paper | Before the declaration | Needed when the invoice does not show the packages.                                                                     | Logistics      | EG-DECLARATION     |
| TRANSPORT   | Transport document                                             | paper | Before the declaration | —                                                                                                                       | Logistics      | EG-DECLARATION     |
| ACID        | ACID number of Nafeza                                          | paper | Before the declaration | Needed for sea freight since 1 October 2021 and for air freight since 1 January 2026. Some air consignments are exempt. | Logistics      | EG-ACI             |
| UCRD        | UCRD number of the export                                      | paper | Before the declaration | Needed at the ports where the new export system has started.                                                            | Logistics      | EG-EXPORT-SYSTEM   |
| TARIFF      | Confirm the Egyptian tariff code of every line                 | task  | Before the declaration | —                                                                                                                       | Customs broker | EG-DECLARATION     |
| PERMIT      | Approval of the control authorities                            | paper | Before the declaration | Needed when the goods are on a control list: food, medicines, chemicals, telecom, used goods and others.                | Customs broker | —                  |
| ORIGIN      | Proof of origin                                                | paper | Before the declaration | Needed when a lower duty of a trade agreement is asked for.                                                             | Logistics      | EG-DECLARATION     |
| RELIEF      | Decision or article that gives the relief, line by line        | paper | Before the declaration | —                                                                                                                       | Customs broker | EG-EXEMPTION       |
| EARLIER     | The earlier declaration of these goods                         | paper | Before the declaration | —                                                                                                                       | Customs broker | —                  |
| LICENCE     | Licence of the project, the warehouse or the shop              | paper | Before the declaration | —                                                                                                                       | Logistics      | —                  |
| ZONE        | Approval of the zone for the goods                             | paper | Before the declaration | —                                                                                                                       | Logistics      | —                  |
| CONTRACT    | Contract, invitation or order for the work                     | paper | Before the declaration | —                                                                                                                       | Logistics      | —                  |
| IDENTITY    | List of the goods with serial numbers, marks or photos         | task  | Before the declaration | —                                                                                                                       | Logistics      | EG-TEMP-EXPORT     |
| MADE_FROM   | Name the import lots the goods were made from                  | task  | Before the declaration | —                                                                                                                       | Factory        | EG-TEMP-ADMISSION  |
| ICA_LETTER  | Letter of the Industrial Control Authority on use and waste    | paper | Before the declaration | —                                                                                                                       | Factory        | EG-DRAWBACK        |
| REFUSAL     | Refusal or decision that the goods go back                     | paper | Before the declaration | —                                                                                                                       | Logistics      | EG-REJECTED        |
| AGREED      | Approval of customs for the change                             | paper | Before the declaration | —                                                                                                                       | Customs broker | —                  |
| BENEFITS    | List the refunds and incentives received before                | task  | Before the declaration | —                                                                                                                       | Finance        | EG-RETURNED-EXPORT |
| DELIVERY    | Delivery order of the carrier                                  | paper | Declaration            | —                                                                                                                       | Logistics      | EG-DECLARATION     |
| SHIP_PERMIT | Shipping permit                                                | paper | Declaration            | —                                                                                                                       | Logistics      | EG-DECLARATION     |
| VALUE       | Check the customs value, the currency and the exchange rate    | task  | Declaration            | —                                                                                                                       | Finance        | EG-DECLARATION     |
| TAXES       | List duty and taxes line by line; what is not known stays open | task  | Declaration            | —                                                                                                                       | Finance        | EG-PAYMENT         |
| GUARANTEE   | Guarantee accepted by customs                                  | paper | Declaration            | —                                                                                                                       | Finance        | —                  |
| COUNT       | Compare packages, weight and quantity with the papers          | task  | Inspection             | —                                                                                                                       | Customs broker | —                  |
| SAMPLES     | Three samples taken by customs                                 | task  | Inspection             | —                                                                                                                       | Customs broker | EG-TEMP-ADMISSION  |
| DESCRIBED   | Description of the goods by customs before they leave          | paper | Inspection             | —                                                                                                                       | Customs broker | EG-TEMP-EXPORT     |
| PAY         | Duty and taxes paid, with the receipt                          | task  | Release and handover   | —                                                                                                                       | Finance        | EG-PAYMENT         |
| RECEIVE     | Goods received and counted at the facility                     | task  | Release and handover   | —                                                                                                                       | Logistics      | —                  |
| EXIT        | Proof that the goods left the country                          | paper | Release and handover   | —                                                                                                                       | Logistics      | EG-DECLARATION     |
| ARRIVED     | Signed copy that confirms the arrival                          | paper | Settlement             | —                                                                                                                       | Customs broker | EG-TRANSIT         |
| LAST_DAY    | Write down the last day customs gave                           | task  | Settlement             | —                                                                                                                       | Customs broker | —                  |
| SETTLE      | Open quantity settled with customs                             | task  | Settlement             | —                                                                                                                       | Customs broker | —                  |
| CLAIM       | Claim for the refund sent and followed                         | task  | Settlement             | —                                                                                                                       | Finance        | EG-DRAWBACK        |
| BACK        | Guarantee given back                                           | task  | Settlement             | Needed when a guarantee covered these goods.                                                                            | Finance        | —                  |

## Legal sources

In the app: `cst.reg_source`, tab LEGAL SOURCES. OFFICIAL was read on a page of the authority; everything else is second hand. None is approved.

| Code               | Text                                                                                                                                                               | Article                                          | Read as   | What it says                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EG-DECLARATION     | [Customs Law 207 of 2020 and its executive regulation: the customs declaration](https://customs.gov.eg/Legislations/InternationalTrade?internationalTradeTypeId=8) | 50                                               | OFFICIAL  | Every consignment has a declaration, exempt goods too. It is valid for three months from its registration. Imports need the delivery order, the transport document and a detailed invoice, a packing list when the invoice does not show the packages, and the origin document when an origin is claimed. Exports need the invoice, the approval of the authorities and the shipping permit. Two customs regimes are never in one declaration. |
| EG-PAYMENT         | [Customs Law 207 of 2020: payment before release](https://alberonsy.com/?p=2979)                                                                                   | 12                                               | SECONDARY | Goods are not released before the duty and the other taxes are paid, except under the regimes the law names.                                                                                                                                                                                                                                                                                                                                   |
| EG-EXEMPTION       | [Customs Law 207 of 2020: exemptions and reduced duty](https://alberonsy.com/?p=2979)                                                                              | 19 to 24                                         | SECONDARY | The law lists the exemptions and reduced rates and what the goods may be used for. Using them for something else, or handing them over, needs customs first.                                                                                                                                                                                                                                                                                   |
| EG-ACI             | [Advance cargo information (ACI): the ACID number](https://customs.gov.eg/PDF_Docs/CustomsGuidingManuals/16.pdf)                                                   | 198                                              | OFFICIAL  | Needed for sea freight since 1 October 2021 and for air freight since 1 January 2026. The number is valid for six months. Some air consignments are exempt, others are handled apart on Nafeza, such as goods that come back. Goods without a number are sent back.                                                                                                                                                                            |
| EG-TEMP-ADMISSION  | [Temporary admission of materials for production](https://customs.gov.eg/Legislations/SpecialSystem?SpecialSystemsTypeId=1)                                        | 33; regulation 155 to 164                        | OFFICIAL  | Export within one year and six months of the release, extended by one year at most when asked for before the last day. The guarantee can be cash, a bank guarantee, assets or an undertaking, each with its own limits. Three samples are taken. The exporter settles with the documents of article 162.                                                                                                                                       |
| EG-TEMP-RELEASE    | [Temporary release of goods and equipment](https://customs.gov.eg/Legislations/SpecialSystem?SpecialSystemsTypeId=8)                                               | 34; regulation 165, 166                          | OFFICIAL  | Release against a cash or bank guarantee and re-export within one year, extended by one more year. Containers have one month. Machines pay 2 % of the duty for each month, 20 % a year at most. The official page and other texts differ on the day whose duty counts at a final release: a reviewer decides.                                                                                                                                  |
| EG-DRAWBACK        | [Drawback: refund of duty on exported products](https://customs.gov.eg/PDF_Docs/CustomsGuidingManuals/17.pdf)                                                      | 36 to 38                                         | OFFICIAL  | Drawback is declared at the import and duty and taxes are paid. Export within one year and six months, extended by one year. The claim stands on a letter of the Industrial Control Authority and the exit of the goods.                                                                                                                                                                                                                       |
| EG-REFUND-UNUSED   | [Refund for foreign goods that leave again as they came](https://customs.gov.eg/PDF_Docs/CustomsGuidingManuals/17.pdf)                                             | 37, 62                                           | OFFICIAL  | Within one year of the payment, for unused goods that can be recognized and are exported by their importer.                                                                                                                                                                                                                                                                                                                                    |
| EG-WAREHOUSE       | [Customs warehouses](https://customs.gov.eg/Legislations/SpecialSystem?SpecialSystemsTypeId=3)                                                                     | 26, 27; regulation 105 to 127                    | OFFICIAL  | Public or private, with a licence and a guarantee. The web page of customs says nine months, the newer guide one year (Ministerial Decision 548 of 2025). Goods leave in parts; the texts differ on how many. Customs counts a part every three months and everything once a year.                                                                                                                                                             |
| EG-TEMP-STORAGE    | [Temporary storage](https://customs.gov.eg/Legislations/SpecialSystem?SpecialSystemsTypeId=4)                                                                      | 28; regulation 128 to 138                        | OFFICIAL  | Two months at most, goods that perish as their state allows. Dangerous goods one month (Ministerial Decision 548 of 2025).                                                                                                                                                                                                                                                                                                                     |
| EG-FREE-ZONE       | [Free zones: customs treatment](https://customs.gov.eg/Legislations/SpecialSystem?SpecialSystemsTypeId=5)                                                          | Investment Law 72 of 2017; regulation 139 to 145 | OFFICIAL  | Customs, the zone and the project inspect together. Goods move to, from and between zones under the transit rules. Shortages are taxed. Projects may trade with each other.                                                                                                                                                                                                                                                                    |
| EG-ECONOMIC-ZONE   | [Economic zones of a special nature: customs treatment](https://customs.gov.eg/Legislations/SpecialSystem?SpecialSystemsTypeId=6)                                  | Law 83 of 2002; regulation 146, 147              | OFFICIAL  | The zone has customs rules of its own. They are not the rules of the free zones.                                                                                                                                                                                                                                                                                                                                                               |
| EG-DUTY-FREE       | [Duty-free shops](https://customs.gov.eg/Legislations/SpecialSystem?SpecialSystemsTypeId=7)                                                                        | 31, 32; regulation 148 to 154                    | OFFICIAL  | A licence for the place, a controlled receipt, and sales to the persons the rules name.                                                                                                                                                                                                                                                                                                                                                        |
| EG-TRANSIT         | [Transit, direct and indirect](https://customs.gov.eg/Legislations/TransitDefinition)                                                                              | 25; regulation 95 to 104                         | OFFICIAL  | The guarantee covers duty and taxes and is released only after the arrival is confirmed. The signed copy of the dispatch comes back within two working days. No number of transit days was found in the text.                                                                                                                                                                                                                                  |
| EG-TEMP-EXPORT     | [Goods that leave for a time and come back](https://customs.gov.eg/Legislations/TravelAndTourism?travelAndTourismId=7)                                             | 20 (6); regulation 77, 283 of the draft          | OFFICIAL  | Customs describes the goods before they leave (form 126 K.M. for goods that are not commercial) with samples, catalogues or marks, and compares them when they come back. No fixed period was found.                                                                                                                                                                                                                                           |
| EG-RETURNED-EXPORT | [Exports that come back refused](https://lawyeregypt.net/?p=19973)                                                                                                 | 20 (6); regulation 77 (b)                        | SECONDARY | Within two years of the export, unchanged, and only after refunds of duty, value added tax or export support are paid back.                                                                                                                                                                                                                                                                                                                    |
| EG-REJECTED        | [Goods refused by an authority](https://alberonsy.com/?p=2979)                                                                                                     | 62                                               | SECONDARY | Refused goods are sent back or destroyed in the time customs sets.                                                                                                                                                                                                                                                                                                                                                                             |
| EG-EXPORT-SYSTEM   | [The new export system and the UCRD number](https://customs.gov.eg/Home/NewsDetail/167)                                                                            | —                                                | OFFICIAL  | Since 6 April 2026 at Ain Sokhna, and port by port after it, every exporter needs a unique consignment reference before the goods arrive at the port.                                                                                                                                                                                                                                                                                          |
| EG-INCOMPLETE      | [Release with documents that are not complete](https://customs.gov.eg/Legislations/InternationalTrade?internationalTradeTypeId=8)                                  | regulation 243 of the draft                      | OFFICIAL  | Customs can release against a guarantee when the papers show enough. The missing papers follow within six months.                                                                                                                                                                                                                                                                                                                              |

## What a broker or lawyer has to settle

- The longest stay in a customs warehouse: one official text says nine months, another one year.
- The day that counts for duty when goods under temporary release stay in the country: two texts differ.
- The period of a temporary export, and the days of a transit: no fixed number was found, so the app asks for the day customs gave.
- The full export guide of 2026 was not obtained; only press reports of it.

## Setup, test and way back

- Setup: migration `20261230230000_customs_file_of_a_shipment`, after `20261230210000_step_5_by_flow`. No setting is needed; the module CST has to be on.
- The goods: migration `20261231090000_goods_under_customs_control`.
- Tests: `tests/db/process/89_customs_file.sql`, `tests/db/process/89_goods_under_control.sql`, `tests/unit/customsFiles.test.ts`, `tests/unit/customsGoods.test.ts`.
- Way back of the app: promote the previous deployment ([runbook](DEPLOYMENT_RUNBOOK.md)). The tables can stay, nothing else reads them.
- To stop new files at once: `drop trigger trg_60_customs_file on ops.shipment_handover;`. STEP 5 goes on without it.
- To remove everything: a fresh backup, then a new migration that drops the triggers, the functions `public.fn_file_*`, `cst.fn_file_*` and `cst.fn_lot_*`, and `cst.file_move`, `cst.file_lot`, `cst.file_account`, `cst.customs_file_event`, `cst.customs_file_item`,
  `cst.customs_file`, `cst.file_step`, `cst.file_fit`, `cst.file_route`. The papers of a file (`cst.paper`, about `CUSTOMS_FILE`) are moved or deleted first. The records of the files are lost.
