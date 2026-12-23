<!-- Made by `npm run scorecard` from functional.json. Do not edit by hand. -->

# COO: Certificate of origin

Whether goods have the origin a trade agreement asks for, and the paper that says so.

**1.5 of 10** (before: 1.5). Measured 2026-12-24 on the branch of releases 1 and 2 (guarantees and claims, zones), tested, not live, before that at commit `eeaeb7b`. Self-assessed: this is not a certification.

- Tables: `goods_services.origin_scheme`, `goods_services.origin_rule`, `goods_services.origin_determination`, `goods_services.lot_origin_history`
- Code: `src/features/customs/components/custody/`

## Database

| Id    | Requirement                                                   | Status        | Evidence               | Still open            |
| ----- | ------------------------------------------------------------- | ------------- | ---------------------- | --------------------- |
| COO-1 | Agreements, rules and decisions are kept                      | VERIFIED PASS | test:tenant 0 problems |                       |
| COO-2 | Register of certificates with number, dates, issuer and state | FAILED        | Not built              | Table of certificates |

## Logic

| Id    | Requirement                                          | Status     | Evidence                                                 | Still open                |
| ----- | ---------------------------------------------------- | ---------- | -------------------------------------------------------- | ------------------------- |
| COO-3 | The origin check works out the content per agreement | UNVERIFIED | public.fn_cmp_origin_check exists; no test of its result | Tests with invented rules |
| COO-4 | One product under several agreements                 | UNVERIFIED | No test                                                  | Scenario 8                |

## Regulatory basis

| Id    | Requirement                             | Status | Evidence                                          | Still open               |
| ----- | --------------------------------------- | ------ | ------------------------------------------------- | ------------------------ |
| COO-5 | Every rule of an agreement has a source | FAILED | The nine agreements have no entry in the register | One source per agreement |

## Automation

| Id    | Requirement                       | Status | Evidence  | Still open        |
| ----- | --------------------------------- | ------ | --------- | ----------------- |
| COO-6 | Warning before a certificate ends | FAILED | Not built | With the register |

## Reports

| Id    | Requirement                        | Status  | Evidence                                | Still open       |
| ----- | ---------------------------------- | ------- | --------------------------------------- | ---------------- |
| COO-7 | Page of one check with its reasons | PARTIAL | Origin check on CUSTODY & DUTY RECOVERY | No page to print |

## Tests

| Id    | Requirement | Status | Evidence  | Still open         |
| ----- | ----------- | ------ | --------- | ------------------ |
| COO-8 | Scenario 8  | FAILED | Not built | After the register |
