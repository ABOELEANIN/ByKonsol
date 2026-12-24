<!-- Made by `npm run scorecard` from functional.json. Do not edit by hand. -->

# COO: Certificate of origin

Whether goods have the origin a trade agreement asks for, and the paper that says so.

**6.8 of 10** (before: 1.5). Measured 2026-12-24 on the branch of releases 1 to 7 (guarantees and claims, zones, proof of origin, landed cost, qualified zones, what goes together, programmes and licences), 1 to 6 live, 7 tested, not live, before that at commit `eeaeb7b`. Self-assessed: this is not a certification.

- Tables: `goods_services.origin_scheme`, `goods_services.origin_rule`, `goods_services.origin_determination`, `goods_services.lot_origin_history`, `cst.origin_proof`, `cst.origin_proof_line`, `cst.regime_pair`
- Code: `src/features/customs/components/custody/`, `src/features/origin/`, `src/features/claims/components/Pairs.tsx`

## Database

| Id    | Requirement                                                   | Status        | Evidence                                                                                                 | Still open |
| ----- | ------------------------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------- | ---------- |
| COO-1 | Agreements, rules and decisions are kept                      | VERIFIED PASS | test:tenant 0 problems                                                                                   |            |
| COO-2 | Register of certificates with number, dates, issuer and state | VERIFIED PASS | cst.origin_proof and origin_proof_line, 20261224013000_origin_proofs.sql; tests/db/process/31_origin.sql |            |

## Logic

| Id    | Requirement                                          | Status        | Evidence                                                                                                                    | Still open |
| ----- | ---------------------------------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------- | ---------- |
| COO-3 | The origin check works out the content per agreement | VERIFIED PASS | tests/db/process/31_origin.sql: content, limit, just above the limit, provisional rule, unknown origin, with invented rules |            |
| COO-4 | One product under several agreements                 | VERIFIED PASS | public.fn_coo_compare; tests/db/process/31_origin.sql, 8: the same goods meet one agreement and fail another                |            |

## Regulatory basis

| Id    | Requirement                             | Status | Evidence                                          | Still open               |
| ----- | --------------------------------------- | ------ | ------------------------------------------------- | ------------------------ |
| COO-5 | Every rule of an agreement has a source | FAILED | The nine agreements have no entry in the register | One source per agreement |

## Automation

| Id    | Requirement                       | Status  | Evidence                                                                            | Still open                             |
| ----- | --------------------------------- | ------- | ----------------------------------------------------------------------------------- | -------------------------------------- |
| COO-6 | Warning before a certificate ends | PARTIAL | PROOF OF ORIGIN names the proofs that end within 30 days, tests/unit/origin.test.ts | No message is sent before the last day |

## Reports

| Id    | Requirement                        | Status  | Evidence                                                                                                                  | Still open       |
| ----- | ---------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| COO-7 | Page of one check with its reasons | PARTIAL | COMPARE AGREEMENTS on PROOF OF ORIGIN shows every rule with its result or why it cannot be worked out; register as a file | No page to print |

## Tests

| Id    | Requirement | Status        | Evidence                                                          | Still open |
| ----- | ----------- | ------------- | ----------------------------------------------------------------- | ---------- |
| COO-8 | Scenario 8  | VERIFIED PASS | tests/db/process/31_origin.sql, 8; browser test "proof of origin" |            |
