<!-- Made by `npm run scorecard` from functional.json. Do not edit by hand. -->

# FZN: Free zone

Goods in a free zone are outside the customs area; what leaves it is counted against what came in.

**3.5 of 10** (before: 3.0). Measured 2026-12-23 on the branch of release 1 (guarantees and claims), tested, not live, before that at commit `eeaeb7b`. Self-assessed: this is not a certification.

- Tables: `goods_services.lot`, `goods_services.custody_balance`, `goods_services.custody_release`
- Code: `src/features/claims/`, `src/features/customs/components/custody/`, `supabase/migrations/20261223233000_guarantees_and_claims.sql`

## Database

| Id    | Requirement                                                | Status        | Evidence               | Still open               |
| ----- | ---------------------------------------------------------- | ------------- | ---------------------- | ------------------------ |
| FZN-1 | Receipts, use and balances are kept with their import line | VERIFIED PASS | 29_claims.sql "V5.0 5" |                          |
| FZN-2 | Stock counts and approved differences per period           | FAILED        | Not built              | Table of period closings |

## Logic

| Id    | Requirement                                             | Status        | Evidence               | Still open                |
| ----- | ------------------------------------------------------- | ------------- | ---------------------- | ------------------------- |
| FZN-3 | 1,000 and 500 received less 800 used leaves 700         | VERIFIED PASS | 29_claims.sql "V5.0 5" |                           |
| FZN-4 | Duty on foreign parts when the product is sold in Egypt | FAILED        | Not built              | Rule has to be read first |

## Regulatory basis

| Id    | Requirement                                          | Status | Evidence                               | Still open   |
| ----- | ---------------------------------------------------- | ------ | -------------------------------------- | ------------ |
| FZN-5 | The rules of Investment Law 72 of 2017 have a source | FAILED | The page of the authority did not open | Read the law |

## Automation

| Id    | Requirement                      | Status  | Evidence                  | Still open           |
| ----- | -------------------------------- | ------- | ------------------------- | -------------------- |
| FZN-6 | Warning when goods stay too long | PARTIAL | DEADLINES on the overview | No message by itself |

## Reports

| Id    | Requirement                | Status | Evidence  | Still open                                         |
| ----- | -------------------------- | ------ | --------- | -------------------------------------------------- |
| FZN-7 | Reconciliation of a period | FAILED | Not built | Opening, in, used, out, waste, difference, closing |

## Tests

| Id    | Requirement        | Status  | Evidence      | Still open     |
| ----- | ------------------ | ------- | ------------- | -------------- |
| FZN-8 | Balance and rights | PARTIAL | 29_claims.sql | Period closing |
