<!-- Made by `npm run scorecard` from functional.json. Do not edit by hand. -->

# COO: Certificate of origin

Whether goods have the origin a trade agreement asks for, and the paper that says so.

**9.0 of 10** (before: 1.5). Measured 2026-12-25 on releases 1 to 18 live, before that at commit `eeaeb7b`. Self-assessed: this is not a certification.

- Tables: `goods_services.origin_scheme`, `goods_services.origin_rule`, `goods_services.origin_determination`, `goods_services.lot_origin_history`, `cst.origin_proof`, `cst.origin_proof_line`, `cst.regime_pair`, `cst.last_day_notice`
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

| Id    | Requirement                             | Status  | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Still open                                                               |
| ----- | --------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| COO-5 | Every rule of an agreement has a source | PARTIAL | Nine agreements with one source each in cst.reg_source (goods_services.origin_scheme.source_id), shown in COMPARE AGREEMENTS; 31_origin.sql "a rule from a source that nobody confirmed gives a condition"; tolerances per agreement, version of the protocol, HS code and day, kept by a portal admin in AGREEMENT RULES: 31_origin.sql "14 % foreign fabric fails under the original rules, 8 %", "where both versions hold, the revised one, 15 %, is enough"; the EU, EFTA and Türkiye sources are confirmed by the owner on 25 December 2026 | The rules of origin of Agadir were not read: its source is not confirmed |

## Automation

| Id    | Requirement                       | Status        | Evidence                                                                                                                                                                                                                                                             | Still open |
| ----- | --------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| COO-6 | Warning before a certificate ends | VERIFIED PASS | cst.fn_last_days and the daily job customs-last-days, 37_last_days.sql: "the message names the paper, the day and what ends", "a day that moved is told again", "the messages of a day are sent once"; PROOF OF ORIGIN also names the proofs that end within 30 days |            |

## Reports

| Id    | Requirement                        | Status        | Evidence                                                                                                                                                          | Still open |
| ----- | ---------------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| COO-7 | Page of one check with its reasons | VERIFIED PASS | COMPARE AGREEMENTS with PRINT and DOWNLOAD: the goods, every agreement, each rule with its result or why it cannot be worked out; browser test of PROOF OF ORIGIN |            |

## Tests

| Id    | Requirement | Status        | Evidence                                                          | Still open |
| ----- | ----------- | ------------- | ----------------------------------------------------------------- | ---------- |
| COO-8 | Scenario 8  | VERIFIED PASS | tests/db/process/31_origin.sql, 8; browser test "proof of origin" |            |
