<!-- Made by `npm run scorecard` from functional.json. Do not edit by hand. -->

# EZN: Economic zone

Goods in a special economic zone; a sale to Egypt is an import.

**2.8 of 10** (before: 1.8). Measured 2026-12-23 on the branch of release 1 (guarantees and claims), tested, not live, before that at commit `eeaeb7b`. Self-assessed: this is not a certification.

- Tables: `goods_services.lot`, `cst.guarantee`, `cst.reg_source`
- Code: `src/features/claims/`, `src/features/customs/components/custody/`, `supabase/migrations/20261223233000_guarantees_and_claims.sql`

## Database

| Id    | Requirement                                                | Status        | Evidence                     | Still open            |
| ----- | ---------------------------------------------------------- | ------------- | ---------------------------- | --------------------- |
| EZN-1 | Receipts, use and balances are kept with their import line | VERIFIED PASS | Same tables as the free zone |                       |
| EZN-2 | Certificate of the foreign parts of a product              | FAILED        | Not built                    | Component certificate |

## Logic

| Id    | Requirement                                            | Status | Evidence  | Still open |
| ----- | ------------------------------------------------------ | ------ | --------- | ---------- |
| EZN-3 | Values are kept apart and a set rule chooses the basis | FAILED | Not built | Scenario 6 |

## Regulatory basis

| Id    | Requirement                                                                      | Status  | Evidence                                                               | Still open               |
| ----- | -------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------- | ------------------------ |
| EZN-4 | Basis, ceiling and day of the rate have a source                                 | PARTIAL | Law 83 of 2002, executive regulation, articles 20 and 21, on sczone.eg | Confirmation by a person |
| EZN-5 | The insurance policy for moved goods has a source and can be kept as a guarantee | PARTIAL | Article 25; guarantee of the kind INSURANCE                            | Confirmation by a person |

## Automation

| Id    | Requirement                      | Status  | Evidence                  | Still open           |
| ----- | -------------------------------- | ------- | ------------------------- | -------------------- |
| EZN-6 | Warning when goods stay too long | PARTIAL | DEADLINES on the overview | No message by itself |

## Reports

| Id    | Requirement                | Status | Evidence  | Still open         |
| ----- | -------------------------- | ------ | --------- | ------------------ |
| EZN-7 | Reconciliation of a period | FAILED | Not built | With the free zone |

## Tests

| Id    | Requirement | Status | Evidence  | Still open            |
| ----- | ----------- | ------ | --------- | --------------------- |
| EZN-8 | Scenario 6  | FAILED | Not built | After the calculation |
