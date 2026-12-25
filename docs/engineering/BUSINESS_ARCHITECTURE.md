# Business architecture

What the app does for whom, and which part does it. State: release 34. What is not there yet is at the end.

## Where it starts and ends

| Flow     | Mandatory starting point                |
| -------- | --------------------------------------- |
| Inbound  | Approved purchase order for materials   |
| Outbound | Approved sales order for finished goods |

Making, negotiating and approving an order stays upstream, in the ERP or business system of the organization. ByKonsol does what follows: execution,
logistics, customs, compliance, costing and the financial reconciliation ([ADR 0019](../adr/0019-starts-from-approved-orders.md)).

## The parts of the business

```mermaid
flowchart TB
  ERP[Upstream: ERP or business system] -- approved orders --> ORDERS
  subgraph Plan[Where it starts]
    ITEMS[Goods & Services] --> ORDERS[Approved purchase and sales orders]
    PARTNERS[External organizations] --> ORDERS
  end
  subgraph Move[Move]
    ORDERS --> SHIP[Shipments and steps] --> MAP[My MAP]
    CONTRACTS[Contracts and tariffs] --> SHIP
  end
  subgraph Control[Customs and industry]
    SHIP --> DECL[Declarations with their places]
    DECL --> CUSTODY[Custody and regimes]
    IDA[Industrial development: approvals] --> DECL
    ICA[Industrial control: figures and factory orders] --> YEAR[Yearly reconciliation]
    CUSTODY --> YEAR --> SETTLE[Settlement with customs]
  end
  subgraph Money[Money]
    CUSTODY --> CLAIMS[Duty back and export support]
    SETTLE --> COST[Landed cost and its adjustments]
    DECL --> COST
    CLAIMS --> COST
    COST --> FIN[Finance of the organization]
  end
```

## The twelve customs modules

| Code | Module                      | Question it answers                                            | Page                                                |
| ---- | --------------------------- | -------------------------------------------------------------- | --------------------------------------------------- |
| FNL  | Final importation           | What was paid for good, and what comes back for refused goods? | `/customs`, `/customs/claims`                       |
| DRW  | Drawback                    | Which paid duty do exports prove?                              | `/customs/claims`, `/customs/custody`               |
| TAD  | Temporary admission         | Which duty is suspended, until when, and what is covered?      | `/customs/custody`, `/customs/obligations`          |
| FZN  | Free zone                   | What is in the zone, and what does a sale to the country cost? | `/customs/zones`                                    |
| EZN  | Economic zone               | The same, with the rules of economic zones                     | `/customs/zones`                                    |
| TMP  | Temporary import            | What does a machine cost each month, and when must it leave?   | `/customs/claims`, `/customs/obligations`           |
| IDA  | Industrial development      | What may be made, and what may be imported for it?             | `/customs/ida`                                      |
| ICA  | Industrial control          | How much material may a product use, and how much was used?    | `/customs/ica`                                      |
| QIZ  | Qualifying industrial zones | Does the quarter meet its shares?                              | `/customs/claims`                                   |
| COO  | Certificate of origin       | Under which agreement do the goods qualify?                    | `/customs/origin`                                   |
| EDF  | Export support              | What can be claimed, and what came in?                         | `/customs/claims`                                   |
| LCM  | Landed cost                 | What do the goods really cost, before and after a settlement?  | `/customs/landed-cost`, `/customs/cost-adjustments` |

Over them stand the control tower (`/customs/control-tower`), the material trace (`/customs/trace`) and the yearly reconciliation
(`/customs/yearly`, `/customs/settlements`). An organization switches each module on or off, and a manager can take one away from a person.

## Who decides

```mermaid
flowchart LR
  PREP[The person who prepares] --> SECOND[A second person inside the organization]
  SECOND --> AUTH[The authority: customs, IDA, ICA, the fund]
  SECOND --> FINANCE[Finance: treatment, acknowledgement, books]
  AUTH --> REC[Its answer is recorded with its paper]
```

- The one who prepares does not approve. An organization with one manager may switch this off for claims; the choice stays in the history.
- An approval inside the organization is never shown as the approval of an authority.
- Finance chooses the treatment of each kind of charge; nothing is preset.
- Sources of law and shared rules are kept by the portal admins, and count as confirmed only when a person says so.

## Existing and proposed

Everything above exists. Proposed, not built: a connection to the ERP that gives the approvals of orders (they are entered or read from a file today), a connection to the accounting program of an organization (the number of the entry is typed today),
a connection to the systems of customs and of both industrial authorities (their papers are recorded by hand).
