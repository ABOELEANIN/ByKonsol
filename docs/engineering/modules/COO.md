<!-- Made by `npm run scorecard` from functional.json, acceptance.json and scenarios.json. Do not edit by hand. -->

# COO: Certificate of origin

Whether goods have the origin a trade agreement asks for, and the paper that says so.

**9.3 of 10**, target 10. Measured 2026-12-26 on release 42 (migration 20261226241000). Self-assessed: this is not a certification. A verified pass gives all points, a partial implementation half, a verified fail and what needs an external verification none. Every criterion counts, passed or open, at its published weight.

Before (programme V7.1) and now, by the formula until V7.1: 9.0 → **9.0**

What the programmes V7.0 to V7.2 corrected:

- A corrected origin of a material gives a new result, and the old one stays with its reason: tested (release 32)
- A certificate on an unconfirmed rule needs an approved exception (release 38)
- Every agreement has a review pack with its open questions (release 39)
- Its figures are tried again on the page of compliance tests (release 41)

- Tables: `goods_services.origin_scheme`, `goods_services.origin_rule`, `goods_services.origin_determination`, `goods_services.lot_origin_history`, `cst.origin_proof`, `cst.origin_proof_line`, `cst.regime_pair`, `cst.last_day_notice`, `cst.origin_answer`, `cst.origin_verification`
- Code: `src/features/customs/components/custody/`, `src/features/origin/`, `src/features/claims/components/Pairs.tsx`, `supabase/migrations/20261225010000_origin_rules_by_version.sql`, `supabase/migrations/20261225153000_trace_tower_and_origin.sql`, `supabase/migrations/20270102050000_trade_agreements_and_origin.sql`

## Database integrity and relationships (15 %)

| Id    | Acceptance criterion                                          | Status        | Points | Evidence                                                                                                 | Acceptance tests | Still open |
| ----- | ------------------------------------------------------------- | ------------- | ------ | -------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| COO-1 | Agreements, rules and decisions are kept                      | VERIFIED PASS | 0.8    | test:tenant 0 problems                                                                                   |                  |            |
| COO-2 | Register of certificates with number, dates, issuer and state | VERIFIED PASS | 0.8    | cst.origin_proof and origin_proof_line, 20261224013000_origin_proofs.sql; tests/db/process/31_origin.sql |                  |            |

## Classification and logic (15 %)

| Id     | Acceptance criterion                                                                                  | Status        | Points | Evidence                                                                                                     | Acceptance tests | Still open |
| ------ | ----------------------------------------------------------------------------------------------------- | ------------- | ------ | ------------------------------------------------------------------------------------------------------------ | ---------------- | ---------- |
| COO-4  | One product under several agreements                                                                  | VERIFIED PASS | 0.5    | public.fn_coo_compare; tests/db/process/31_origin.sql, 8: the same goods meet one agreement and fail another |                  |            |
| COO-9  | Rules have versions with their days: the tolerance follows agreement, version, HS code and export day | VERIFIED PASS | 0.5    | 31_origin.sql "versions"                                                                                     |                  |            |
| COO-16 | Questions, marks of a certificate and checks of an authority decide the state of a proof              | VERIFIED PASS | 0.5    | 89_zzzzz_zzzzzzzzzzzzz_agreements.sql; browser test "proof of origin"                                        |                  |            |

## Calculation accuracy (15 %)

| Id     | Acceptance criterion                                                      | Status        | Points | Evidence                                                                                                                    | Acceptance tests                      | Still open |
| ------ | ------------------------------------------------------------------------- | ------------- | ------ | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ---------- |
| COO-3  | The origin check works out the content per agreement                      | VERIFIED PASS | 0.8    | tests/db/process/31_origin.sql: content, limit, just above the limit, provisional rule, unknown origin, with invented rules |                                       |            |
| COO-14 | A corrected origin of a material gives a new result and keeps the old one | VERIFIED PASS | 0.8    | 60_whole_ways.sql                                                                                                           | [scenario 9](../SCENARIO_EVIDENCE.md) |            |

## Regulatory compliance (15 %)

| Id     | Acceptance criterion                                                                               | Status                | Points | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Acceptance tests                       | Still open                                                               |
| ------ | -------------------------------------------------------------------------------------------------- | --------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------ |
| COO-5  | Every rule of an agreement has a source                                                            | PARTIALLY IMPLEMENTED | 0.3    | Nine agreements with one source each in cst.reg_source (goods_services.origin_scheme.source_id), shown in COMPARE AGREEMENTS; 31_origin.sql "a rule from a source that nobody confirmed gives a condition"; tolerances per agreement, version of the protocol, HS code and day, kept by a portal admin in AGREEMENT RULES: 31_origin.sql "14 % foreign fabric fails under the original rules, 8 %", "where both versions hold, the revised one, 15 %, is enough"; the EU, EFTA and Türkiye sources are confirmed by the owner on 25 December 2026 |                                        | The rules of origin of Agadir were not read: its source is not confirmed |
| COO-11 | The rules of the African free trade area have a source                                             | PARTIALLY IMPLEMENTED | 0.3    | Annex 2 and Appendix IV on the pages of the African Union; the list of states and chapter 61 were not final                                                                                                                                                                                                                                                                                                                                                                                                                                       |                                        | The list of State Parties and the final rules of chapter 61              |
| COO-15 | A certificate on an unconfirmed rule is not issued without an exception approved by another person | VERIFIED PASS         | 0.5    | 69_currency_and_exceptions.sql                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | [scenario 21](../SCENARIO_EVIDENCE.md) |                                                                          |

## Financial integrity (10 %)

| Id     | Acceptance criterion                           | Status        | Points | Evidence                                                                                        | Acceptance tests | Still open |
| ------ | ---------------------------------------------- | ------------- | ------ | ----------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| COO-10 | The same goods are proven once in an agreement | VERIFIED PASS | 1.0    | 31_origin.sql; tests/db/process/concurrent.sh "the same exported goods get one proof of origin" |                  |            |

## Workflow and automation (10 %)

| Id    | Acceptance criterion              | Status        | Points | Evidence                                                                                                                                                                                                                                                             | Acceptance tests | Still open |
| ----- | --------------------------------- | ------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| COO-6 | Warning before a certificate ends | VERIFIED PASS | 1.0    | cst.fn_last_days and the daily job customs-last-days, 37_last_days.sql: "the message names the paper, the day and what ends", "a day that moved is told again", "the messages of a day are sent once"; PROOF OF ORIGIN also names the proofs that end within 30 days |                  |            |

## Frontend and user experience (5 %)

| Id     | Acceptance criterion                                                   | Status                         | Points | Evidence                                                                                                                                                              | Acceptance tests | Still open                                                           |
| ------ | ---------------------------------------------------------------------- | ------------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | -------------------------------------------------------------------- |
| COO-12 | Works in the browser                                                   | VERIFIED PASS                  | 0.3    | Opened in the browser in the dark and the light theme, by keyboard, against the automatic WCAG rules, and on a phone: tests/screens/screens.spec.ts "proof of origin" |                  |                                                                      |
| COO-13 | A person of an organization has worked with the pages of the programme | EXTERNAL VERIFICATION REQUIRED | 0.0    | Tested with invented data only, in the browser tests                                                                                                                  |                  | The owner or a manager goes through the pages and says what is wrong |

## Reporting and reconciliation (5 %)

| Id    | Acceptance criterion               | Status        | Points | Evidence                                                                                                                                                          | Acceptance tests | Still open |
| ----- | ---------------------------------- | ------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------- |
| COO-7 | Page of one check with its reasons | VERIFIED PASS | 0.5    | COMPARE AGREEMENTS with PRINT and DOWNLOAD: the goods, every agreement, each rule with its result or why it cannot be worked out; browser test of PROOF OF ORIGIN |                  |            |

## Testing and verification (10 %)

| Id    | Acceptance criterion | Status        | Points | Evidence                                                          | Acceptance tests | Still open |
| ----- | -------------------- | ------------- | ------ | ----------------------------------------------------------------- | ---------------- | ---------- |
| COO-8 | Scenario 8           | VERIFIED PASS | 1.0    | tests/db/process/31_origin.sql, 8; browser test "proof of origin" |                  |            |
