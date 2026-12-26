# States and steps

Diagrams of each are on its own page. A step that does not fit the state is refused by the database, also when two people press at once.

| Record                       | States                                                                                   | Second person               | Diagram                                                              |
| ---------------------------- | ---------------------------------------------------------------------------------------- | --------------------------- | -------------------------------------------------------------------- |
| Declaration                  | draft, lodged, inspection, assessed, paid, released, cancelled                           | no                          | below                                                                |
| Claim                        | draft, review, ready, sent, examined, part approved, approved, refused, appealed, closed | yes                         | [engine](CUSTOMS_COMPLIANCE_ENGINE.md#a-claim)                       |
| Obligation                   | draft, approved, refused                                                                 | yes                         | [ledger](CUSTOMS_OBLIGATION_LEDGER.md)                               |
| Release for the local market | draft, approved, done, reversed, withdrawn                                               | yes                         | [transitions](CUSTOMS_REGIME_TRANSITIONS.md)                         |
| Licence                      | draft, active, suspended, replaced, ended, withdrawn                                     | yes                         | below                                                                |
| Need, submission, approval   | draft, approved, sent, acknowledged, answered, refused, replaced                         | yes                         | [requirements](IMPORT_REQUIREMENTS.md)                               |
| Consumption figures          | draft, approved, sent, answered, refused, replaced                                       | yes                         | [submissions](ICA_SUBMISSION_MANAGEMENT.md)                          |
| Yearly report                | versions with sixteen steps                                                              | yes                         | [reconciliation](ANNUAL_CUSTOMS_RECONCILIATION.md)                   |
| Settlement                   | inside, at customs, paid, Finance                                                        | yes                         | [settlement](FISCAL_YEAR_SETTLEMENT.md)                              |
| Cost adjustment              | draft to closed                                                                          | yes                         | [Finance](FINANCE_ADJUSTMENT_WORKFLOW.md)                            |
| Bill of a provider           | entered, fits or differs, in dispute, agreed, withdrawn                                  | yes                         | [bills](PURCHASING_SHIPPING_CONTRACTS.md#bills-of-service-providers) |
| Guarantee                    | free, in use, asked to be given back, ended (last day, cancelled, replaced)              | yes, to give back           | [guarantees](CUSTOMS_GUARANTEES.md)                                  |
| File of a shipment           | open, closed, opened again                                                               | no                          | [file](PURCHASING_SHIPPING_CONTRACTS.md#the-file-of-a-shipment)      |
| Approval of an order         | waiting, trusted, refused, withdrawn; every version stays                                | yes, unless the ERP sent it | [ADR 0020](../adr/0020-approvals-that-can-be-trusted.md)             |
| Line on a shipment           | picked, packed, sent, delivered, sent back; on hold when it no longer fits its order     | no                          | the same                                                             |
| Share of an import           | proposed, approved, refused, taken back, replaced by a new version                       | yes                         | below                                                                |
| Exception for a rule         | proposed, approved, refused, taken back; over after its last day                         | yes                         | below                                                                |
| Exchange rate                | proposed, approved, refused, taken back                                                  | yes                         | [ADR 0022](../adr/0022-exceptions-and-exchange-rates.md)             |
| Order in a zone              | open, finished, cancelled; delivered in parts                                            | no                          | below                                                                |
| Source of law                | unverified, located, under review, verified, approved, superseded, expired, disputed     | yes, to approve             | [ADR 0024](../adr/0024-legal-sources-have-a-status.md)               |
| Proof of origin              | worked out from paper, check and day                                                     | yes                         | [engine](CUSTOMS_COMPLIANCE_ENGINE.md#proof-of-origin)               |

## Import

```mermaid
flowchart LR
  A[Order] --> B[Shipment, contract, ACID] --> C[Declaration: POF, POD, regime] --> D[Lodged, inspected, assessed]
  D --> E[Paid or suspended] --> F[Released] --> G[Custody or free stock] --> H[Landed cost]
```

## Export

```mermaid
flowchart LR
  A[Sales order] --> B[Product and the lots in it] --> C[Declaration: POF, POL] --> D[Released] --> E[Left the country]
  D --> F[Duty discharged or claimed]
  D --> G[Origin, zone entry, support]
```

## A year with an order made from several imports

```mermaid
flowchart LR
  O[Finished order: one material, several imports] --> S{Approved share?}
  S -- no --> G[No quantity, no duty, no approval: a gap in the report]
  G --> P[A person writes the share, with the paper of the authority] --> A[A second person approves] --> S
  S -- yes --> D[Difference of each import, from its own first day] --> T[Settlement] --> C[Closed year]
```

## Nothing goes out on an unconfirmed rule

```mermaid
flowchart LR
  R[Settlement, claim or certificate] --> Q{Official source confirmed?}
  Q -- yes --> OUT[May go to the authority]
  Q -- no --> E{Approved exception for this record, not over?}
  E -- yes --> OUT
  E -- no --> X[Refused: propose an exception with legal basis, reason, evidence and last day]
  X --> B[A second person approves] --> E
```

## An order in a zone, delivered in parts

```mermaid
flowchart LR
  I[Material taken into work] --> W[Work in progress]
  W --> P[Part /1: finished order with its own material] --> U[Certificate, export or sale]
  W --> L[Waste, scrap, back to the store]
  W --> F[The rest: the order itself is finished] --> U
```

## Origin, qualified zones and support

```mermaid
flowchart TB
  X[Export line] --> R{Rule of the agreement, version and day}
  R -- met --> P[Proof, confirmed by a second person]
  R -- not met or not known --> N[Named with the reason]
  X --> Q[Entry of the quarter] --> S{Each share by itself, evidence valid on its day}
  S -- met --> QP[Period closed]
  S -- evidence missing --> QM[Evidence is asked for]
  X --> E[Value × rate + added − taken off] --> C[Claim] --> D[Decision] --> M[Money, and what Finance recognised]
```

## Licence

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> ACTIVE: document and second person
  ACTIVE --> SUSPENDED
  SUSPENDED --> ACTIVE
  ACTIVE --> REPLACED: amendment or renewal
  ACTIVE --> ENDED
```

## Approval

```mermaid
flowchart LR
  LM[A manager, or a work role that prepares] --> LD[Another manager, or a work role that approves this area]
  LD --> A[Authority]
  LD --> F[Finance]
  PA[Portal admin] --> SRC[Sources of law and shared rules]
```

### One list, absence, and what waits too long

`/approvals` (release 33) shows all that waits for a second person: every kind in [APPROVAL_MATRIX.md](APPROVAL_MATRIX.md), from claims and bills to yearly reports (`ops.fn_waiting`). Approving
there runs the same function as the page of the record, with the same checks.

```mermaid
flowchart LR
  M[Manager is away] --> H[Hands over: a colleague, first and last day] --> S[The stand-in approves on this page only]
  S --> O{Prepared by the stand-in or by the manager who is away?}
  O -- yes --> X[Refused: another manager decides]
  O -- no --> D[Decided, kept with both names]
  W[Waits 3 days] --> R[The managers are told, once] --> L[Waits 7 days: the Logistics Director is told, once]
```

- The right counts for the length of one call (`ops.approval_pass`), so no other page or function opens for the stand-in.
- It ends by itself after the last day, when it is taken back, or when one of the two gets another role. At most three months at a time.
- The days (3 and 7) are set on the page. The job runs once a day; a message that cannot be sent is tried again the next day.
