# Customs compliance engine

How imports, custody, exports, guarantees and claims hang together. Page: GUARANTEES & CLAIMS (`/customs/claims`), beside CUSTODY &
DUTY RECOVERY (`/customs/custody`). Migration: `20261223233000_guarantees_and_claims.sql`.

## From the import to the money

```mermaid
flowchart LR
  ICD[Import declaration line] --> LOT[Lot in custody]
  ICD --> TAX[Duty: estimate and paid]
  LOT --> USE[Export consumption]
  LOT --> OUT[Release: waste, sale, export]
  USE --> ECD[Export declaration line]
  TAX --> DRW[Claim for duty back]
  USE --> DRW
  ECD --> DRW
  ECD --> EDF[Claim for export support]
  ICD --> GUA[Use of a guarantee]
  DRW --> CASH[Money received]
  EDF --> CASH
```

Each arrow is a foreign key, so an amount can be followed back to its import line, its lot and its export line.

## A claim

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> REVIEW
  REVIEW --> READY: approved by a second person
  REVIEW --> DRAFT: sent back
  READY --> SUBMITTED
  SUBMITTED --> UNDER_REVIEW
  UNDER_REVIEW --> INFO_REQUESTED
  INFO_REQUESTED --> UNDER_REVIEW
  SUBMITTED --> PART_APPROVED
  UNDER_REVIEW --> PART_APPROVED
  UNDER_REVIEW --> APPROVED
  UNDER_REVIEW --> REJECTED
  PART_APPROVED --> APPEALED
  REJECTED --> APPEALED
  APPEALED --> APPROVED
  APPROVED --> CLOSED
  PART_APPROVED --> CLOSED
  REJECTED --> CLOSED
```

READY is the approval of the organization. Only a decision of the authority (step DECIDE, with its reference) makes an amount
approved. A decision, a receipt or a write-off is taken back by a new line in `cst.claim_event`, never by a change or a delete.

## Calculations

| Amount              | Formula                                                                                            | Function             |
| ------------------- | -------------------------------------------------------------------------------------------------- | -------------------- |
| Duty back, proven   | duty paid × share of the import used in released exports within the last day × share of the scheme | `cst.fn_drawback`    |
| Left to claim       | proven, less what every claim that is not cancelled asks for or holds                              | `cst.fn_claims_hold` |
| Export support      | value claimed × rate of the programme                                                              | `fn_rcv_claim_save`  |
| Undecided           | claimed − approved − refused                                                                       | `cst.fn_claim_money` |
| To receive          | approved − received − written off                                                                  | `cst.fn_claim_money` |
| Suspended           | estimate of duty and taxes × part of the import still in custody                                   | `cst.fn_suspended`   |
| Without a guarantee | suspended − (guarantees in use − guarantees in use after their last day)                           | `lib/claims.ts`      |

## A period of customs custody

`cst.fn_custody_moves` gives every movement of a lot with its day: received, used, released, destroyed. The opening of a period is the sum
before its first day, the book is the sum up to its last day, so the opening of the next period is always the closing of the one before.

1. The manager opens a period that is over. The next one follows without a gap, and only when the one before is closed.
2. Every lot with a book other than 0 is counted. A difference needs its reason. It changes no balance: goods leave custody only with their paper.
3. Another person closes the period. The quantities are then stored with the counts.
4. From then on the database refuses a receipt, a use, a release or a reversal with a day in the period. Only the last period can be opened
   again, with a reason that stays in its note.

## A product made in a zone and sold in the country

| Value              | Where it comes from                                           |
| ------------------ | ------------------------------------------------------------- |
| Foreign parts      | The import line of each lot, never typed                      |
| Local parts        | Typed for each part                                           |
| Manufacturing cost | Typed                                                         |
| Operating cost     | Typed                                                         |
| Selling price      | Typed                                                         |
| Margin             | Selling price less all parts and costs                        |
| Value in the books | Typed, used in no calculation                                 |
| Value for customs  | Chosen by the valuation rule of the zone on the day of making |
| Duty               | Rate of each foreign part, or of the product, by the rule     |

A valuation rule names its legal source and the days on which it holds. Without a rule, or when a value that the rule needs is unknown, there is
no value for customs and no approval. An approval stores the figures. The foreign parts leave custody only with the number of the customs
declaration, and come back when the certificate is sent back.

## Proof of origin

A proof (`cst.origin_proof`) is a paper: issued for an export, or received with an import. Its state is worked out each time from the paper,
the saved check behind it (`goods_services.origin_determination`) and today, so a paper alone never says that a rule is met.

| State                | When                                                                               |
| -------------------- | ---------------------------------------------------------------------------------- |
| Under review         | Nobody but the one who entered it has confirmed it                                 |
| Rule met             | Issued under an agreement, confirmed, and every line has a saved check that is met |
| Met with a condition | The rule is not confirmed, or its tolerance leaves materials out                   |
| Not verified yet     | A received or non-preferential paper without an answer of the authority            |
| Verified             | The answer of the authority is recorded                                            |
| Rule not met         | A check fails, or the export behind it was reversed                                |
| Expired, suspended   | The last day has passed, or the proof was suspended; also revoked and replaced     |

`public.fn_coo_compare` checks one export under every agreement, each by its own rules, and stores nothing. An agreement that cannot be worked
out says why. Materials of unknown origin are named: when a rule fails because of them, the answer is that evidence is missing. The same
exported goods are named once per agreement.

### What a person answers

Four questions (`cst.origin_answer`) cover what no number shows: wholly obtained, the work of the rule, more than simple steps, and direct transport.
Goods that are wholly obtained need no other rule. An answer with no stops the proof, an open one gives a condition. A certificate also carries marks
(an invoice of another company, a sale through a third country, an issue after the export), and `goods_services.origin_scheme` says whether the
agreement accepts each. A check by an authority (`cst.origin_verification`) has a last day; a proof it does not confirm is suspended.

### Which tolerance counts

No tolerance is written into the code. `goods_services.origin_rule` keeps it by agreement, version of the protocol (ORIGINAL of 2012, REVISED of
2023), HS code and days, with the work required, the materials left out and the condition; `goods_services.origin_group_country` keeps the
countries whose materials count, as parties (BILATERAL) or besides them (DIAGONAL). The day of the export picks the rules. Two versions that
hold at the same time are alternatives. A portal admin keeps the rules in the tab AGREEMENT RULES. For garments (HS 61 and 62):

| Agreement | Version  | Foreign textile materials, value | Weight, mixed goods | Since            |
| --------- | -------- | -------------------------------- | ------------------- | ---------------- |
| EU        | Revised  | 15 %                             | 15 %                | 11 March 2025    |
| Türkiye   | Original | 8 %                              | 10 %                | before           |
| Türkiye   | Revised  | 15 %                             | 15 %                | 26 February 2026 |
| EFTA      | Original | 8 %                              | 10 %                | before           |
| Agadir    | Original | 8 % (not confirmed)              | 10 %                | before           |

## Landed cost

The landed cost of a lot is its value on the declaration, the costs that belong to the goods, and the duty that was paid less the duty that came
back (`cst.fn_lot_cost`). While the value or the duty is unknown there is no total.

| Treatment of a kind of cost       | In the landed cost | Example                           |
| --------------------------------- | ------------------ | --------------------------------- |
| Part of the cost of the goods     | Yes                | Freight, port, clearance          |
| Cost of the period                | No, shown          | Demurrage                         |
| Comes back                        | No, shown          | A tax credit                      |
| Already in the value of the goods | No, shown          | Freight inside the declared value |

Every kind of cost has one way to be divided: value, quantity, gross or net weight, volume, chargeable weight, pallets, packages, containers, TEU,
purchase orders, or a mix of up to three of them. How a lot came is kept in `goods_services.lot_packing` and `goods_services.lot_container`; goods in
one container share it by their value. While one of the lots does not say what the division needs, the cost is refused and nothing is guessed.

A cost has a stage. Of each kind the most certain one counts, so nothing is added twice:

budget → quote → estimate → ordered → owed without an invoice → actual

One invoice can be divided over several consignments; its parts are saved and taken back together. A cost is never changed: it is taken back
with an opposite line. The duty is never entered as a cost: it is read from the declaration, and suspended duty is an obligation, not a cost.

Container days (`ops.fn_unit_days`): the day after the arrival is day 1; a container that is not returned counts until today; the return of one
container never ends the days of another. The amount can be booked as a cost of the consignments (`public.fn_lcm_days_save`): owed while a container is
out, actual when the last one is back. A container that is saved again corrects it by itself; the days that only pass are
counted every night by `cst.fn_days_cost_run()` (job `container-days-cost`), for costs that a person added once.

Prices of contracts (`ops.contract_price`) are worked out for the consignments that came while the contract was valid (`cst.fn_price_offers`): for a
consignment, container, TEU, kg, cubic metre, percent of the value, or container and day. They are planned costs, never an invoice.

The report (`public.fn_lcm_report`) shows logistics cost and landed cost by supplier, origin, destination, Incoterm, shipment, consignment or goods, and
per kg, cubic metre, container and TEU. A figure stays empty while one of the lots does not have the weight, volume or containers it needs.

## A period of a qualified industrial zone

A factory (`cst.qiz_facility`) has periods (`cst.qiz_period`) with exports and content that was bought or worked in (`cst.qiz_entry`).
Each rule (`cst.qiz_rule`, with its legal source) names which content counts and its smallest share of the exports.

- share = content that counts / exports, or / the cost of production when the period is worked out by it, in the currency of the period. It is compared before it is rounded; exactly the smallest share is enough.
- Content counts only with evidence that is valid on the day of its invoice. When the content without evidence would be enough, the result is
  "evidence is missing" and not "not met".
- Every rule is worked out by itself: too much of one content does not help another rule. The period has the rules of its last day.
- A result under a source that nobody has confirmed is met with a condition. An export on a day without qualification gives "factory not qualified".
- An export needs a product of the list (`cst.qiz_product`), an approved address (`cst.qiz_address`), the declaration of the manufacturer and, when it
  was sold through another company, invoices that follow one another (`cst.qiz_invoice`). What is missing stands in the tab EXCEPTIONS.
- An invoice or an export declaration line counts once, in one period. A closed period keeps the result it was closed with, and its rule cannot change.

## Amounts that are never added together

| Amount                      | Kept in                                        | Never shown as       |
| --------------------------- | ---------------------------------------------- | -------------------- |
| Estimate of duty            | `cst.declaration_tax.amount`                   | Paid                 |
| Duty paid, from the receipt | `cst.declaration_tax.paid_amount`              | A refund that is due |
| Suspended duty              | Worked out from custody                        | Paid, or a cost      |
| Guarantee in use            | `cst.guarantee_move`                           | Money spent          |
| Claimed, approved, received | `cst.claim_line`, `cst.claim_event`            | One another          |
| Another currency            | `cst.claim.currency`, `cst.guarantee.currency` | Part of a total      |

## Rules that hold in the database

- A release of a guarantee needs the reference of customs. Production or export alone frees nothing.
- Duty cannot be recorded as paid on goods under a regime that suspends it.
- A change of a declaration, its taxes or an export consumption is refused when a claim would then ask for more than is proven.
- The value of an export line is claimed once in a programme.
- A claim without a confirmed legal source needs a reason at its approval.
- Two people at the same time: each change of an organization waits for the one before it, so what is left goes to one of them.

## Support programmes and licences of a zone

`cst.support_programme` keeps what a paper of the authority says: which days of release count, by when to apply, the most one organization can get,
and whether exports from a zone are left out. `cst.support_rate` has its rates per sector and start of the HS code. Only a portal admin writes them,
and only with a legal source; the list starts empty. A claim that names a programme of the list, in whatever letters, takes only a rate of its HS
code, only exports of its days, and never brings the claims of the organization above the limit; what the authority refused is free again. Once a
claim uses it, the rates and the limit stay: new rates are a new programme. A claim that is sent after the last day needs a reason.

A programme also names its council, its markets and the share of the export money that has to be in the bank before a claim is sent. `cst.export_receipt`
keeps the money received for each export (append only; a mistake is taken back by an opposite entry), and SEND is refused below that share. EXPORT MONEY &
EXPECTED SUPPORT (`public.fn_edf_forecast`) shows what each programme would pay for exports not claimed yet, only from rates that are in the list.

`cst.zone_licence` is the licence of an organization in a zone: approved activity, goods, customs office and days. Goods in a zone that no licence
of today covers are named on the tab LICENCES. Nothing is refused, because the zone decides about it. Both last days stand in DEADLINES.

## Messages before a last day

`cst.fn_last_days` is the one list of last days: goods in custody, used guarantees, ACID numbers, claims, support programmes, zone licences, proofs of
origin and open periods of qualified zones. DEADLINES shows it, and the daily job `customs-last-days` (05:10 UTC) sends the Logistics Manager and the
Logistics Director of each organization one message on My Portal with every day that reached a step and was not told yet. `cst.last_day_notice` keeps
what was told, so a day is told once for each step and once after it has passed; a day that moves is told again. The steps are 30, 7 and 1 days before
until the organization chooses others (`cst.compliance_setting.notice_days`). They are a choice, not a rule of law. An organization without a manager
is told through the portal admins. One organization that fails leaves a warning in the log of the database and is tried again the next day.

## Goods that are exported again unchanged

Foreign goods that leave as they came in get their duty back under a rule of their own (article 37), beside the materials in exported products
(article 36). `public.fn_rcv_return_save` takes the quantity out of the lot (`goods_services.custody_release`, so it can never be used twice) and
keeps in `cst.return_export` the export line, why the duty comes back (no local equivalent, or rejected for good) and the paper with which customs
checked the goods before they left. The last day counts from the payment of the duty, not from the release: `entitlement_scheme.return_months`.

`cst.fn_returns` is the one place that says whether a return proves anything: customs has to release the export by that day. `cst.fn_drawback` adds
its share to what went into products, never above the whole import. An export line carries no more goods than it says. While the export is not
released, its last day is among the DEADLINES. A return is taken back by a second row with a reason, not while a claim stands on it.

## Reports on paper

`public.fn_tad_report` gives temporary admission between two days: opening, received, used, released, destroyed and what is left of each lot, the duty
and taxes that are suspended on it, and the guarantees as they stood on the last day. `cst.fn_lot_taxes` is the one place that says what a unit of a
lot costs, for the report and for the overview. A guarantee of another regime counts only with what was used for a temporary admission.

PRINT (`src/features/documents/print.ts`) puts what a card shows on the paper of the organization: tables and texts in the language of the person, with
the header, footer and stamp of DOCUMENT SETTINGS, and without buttons.

## Production in a zone

`cst.zone_order` is one batch and `cst.zone_move` its movements: taken into work, back to the store, scrap, loss and by-product; without an order, local
material that came in and goods that left, each with its paper. A movement is never changed: a second row takes it back with a reason.

Products that are ready before the whole batch are delivered with `public.fn_zone_order_part`. The part becomes a finished order of its own
(`cst.zone_order.part_of`, number of the order with /1, /2) and its material moves from the order into it on one day, so the book of customs,
certificates, exports, periods and the trace of the material count it like any other order. The rest stays in work. The last part is the end of the order
itself. A part that was typed wrong is opened again and corrected.

None of this lets goods out of custody. The balance of a lot in the book of customs stays the same, and `cst.fn_zone_places` only says where it is:

| Place          | What is in it                                                                         |
| -------------- | ------------------------------------------------------------------------------------- |
| In work        | material of open orders                                                               |
| In products    | material of finished orders, less what left with an export or a component certificate |
| Scrap and loss | less what was destroyed with its paper                                                |
| In store       | the rest, so the four always add up to the book; below 0 means a movement is missing  |

Local material, products and by-products have no import line, so `cst.fn_zone_goods` keeps a balance of their own. A product of one order can be the
material of the next. The order shows what was taken beside what the bill of material of its first day says. Nothing can be dated in a closed period.

## Which regimes go together

One export may support several assessments. `cst.regime_pair` has one answer for each two of the eight modules, the same for every organization:
go together, go together under a condition, exclude each other, have nothing to do with each other, has to be checked, or does not occur. An
answer in law needs its legal source; without one it stays "has to be checked". At the start only landed cost has an answer, because it uses no
goods and claims nothing. The tab WHAT GOES TOGETHER shows every export that is used more than once and the pairs that somebody has to check.

When two exclude each other, the database refuses whichever comes second for the same export: a claim, a proof of origin, an entry of a qualified
zone, or goods of a regime that go into it.

What never counts twice, whatever the list says:

| Two uses of the same goods                 | How it is refused                             |
| ------------------------------------------ | --------------------------------------------- |
| Suspended duty and duty back               | Suspended duty cannot be recorded as paid     |
| The same duty in two claims                | The proven duty of the import line            |
| The same export value twice in a programme | The value of the export line                  |
| The same material in two exports           | The balance of the lot                        |
| The same export in two periods of a zone   | One entry per export line                     |
| Duty and its refund in the landed cost     | The refund counts when the money was received |

## Papers of a claim

`cst.claim_file` lists the papers of a claim: application, declarations, receipts, proof of exit, letters and so on. The file itself is in the
private storage bucket `documents`, under `<organization>/claims/<claim>/`. Policies on `storage.objects` let only managers read and send files
there, and refuse to delete a file that is in the list. `public.fn_rcv_file_save` checks that the file is in the folder of this claim and did
arrive, and takes its size from the storage. `public.fn_rcv_file_remove` takes a paper out with a reason; the paper, the reason and the file stay.
A cancelled claim takes no more papers. The app does not read what is in a paper and does not say whether the papers of a claim are complete.

## Taxes beside the duty at a sale from a zone

`cst.component_tax` keeps the taxes of a component certificate in the order in which they are worked out: which tax, its rate, what it is worked
out on (value for customs, with duty, with duty and the taxes above, or the selling price) and the law or paper that gives the rate. The app
knows no rate and proposes none. `cst.fn_certificate_taxes` works out the amounts. While a value is unknown, the tax stays empty, and so does
every tax that counts it. Then the certificate cannot be approved. The approval keeps the amounts, and sending back clears them.

## Machinery released temporarily

`cst.machine_stay` lists the machines that customs released temporarily, each with its import line. `cst.machine_rule` keeps the charge: a
share of the duty for each month or part of a month, and the most in a year, with its legal source and its days. `cst.fn_machines` works out
the charge until today, or until the day the machine left. It stays empty while the duty or the rule is unknown. `cst.machine_payment` keeps
what was paid, as the receipts of customs say. The law does not say from when a year is counted: the app counts from the release. At a final
release customs takes the charge of that month off the duty; the app does not do that yet. Passenger cars and yachts have another charge and
are not covered.
