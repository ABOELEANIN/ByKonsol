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

## Which regimes go together

| Two uses of the same goods                  | Enforced now                                              |
| ------------------------------------------- | --------------------------------------------------------- |
| Suspended duty and duty back                | Yes: suspended duty cannot be recorded as paid            |
| The same duty in two claims                 | Yes                                                       |
| The same export value twice in a programme  | Yes                                                       |
| The same material in two exports            | Yes: the balance of the lot                               |
| Export support for goods from a free zone   | No, open                                                  |
| Duty back and export support for one export | Allowed; no source read says that they exclude each other |
