<!-- Made by `npm run scorecard` from functional.json. Do not edit by hand. -->

# LCM: Landed cost

All cost of bringing goods in, divided over the goods.

**2.5 of 10** (before: 2.5). Measured 2026-12-24 on the branch of releases 1 and 2 (guarantees and claims, zones), tested, not live, before that at commit `eeaeb7b`. Self-assessed: this is not a certification.

- Tables: `goods_services.landed_charge`, `goods_services.landed_run`, `goods_services.landed_allocation`, `goods_services.charge_type`
- Code: `supabase/migrations/`

## Database

| Id    | Requirement                                | Status        | Evidence               | Still open |
| ----- | ------------------------------------------ | ------------- | ---------------------- | ---------- |
| LCM-1 | Charges, runs and divided amounts are kept | VERIFIED PASS | test:tenant 0 problems |            |

## Logic

| Id    | Requirement                                                              | Status     | Evidence                                                          | Still open                |
| ----- | ------------------------------------------------------------------------ | ---------- | ----------------------------------------------------------------- | ------------------------- |
| LCM-2 | A cost of 100,000 divided 60, 30 and 10 % over the goods                 | UNVERIFIED | goods_services.allocate_landed_cost exists; no test of its result | Scenario 7                |
| LCM-3 | Container days: 100 a day, 5 free days, back on day 8 and 12 makes 1,000 | PARTIAL    | My MAP works out demurrage per shipment                           | Per container; scenario 7 |

## Regulatory basis

| Id    | Requirement                                                              | Status | Evidence  | Still open              |
| ----- | ------------------------------------------------------------------------ | ------ | --------- | ----------------------- |
| LCM-4 | Duty is taken from the declaration and never counted twice with a refund | FAILED | Not built | Net cost after drawback |

## Automation

| Id    | Requirement                 | Status     | Evidence  | Still open        |
| ----- | --------------------------- | ---------- | --------- | ----------------- |
| LCM-5 | A new charge divides itself | UNVERIFIED | No screen | Screen of charges |

## Reports

| Id    | Requirement                         | Status | Evidence  | Still open        |
| ----- | ----------------------------------- | ------ | --------- | ----------------- |
| LCM-6 | Landed cost per unit with its parts | FAILED | No screen | Screen and export |

## Tests

| Id    | Requirement | Status | Evidence  | Still open     |
| ----- | ----------- | ------ | --------- | -------------- |
| LCM-7 | Scenario 7  | FAILED | Not built | Write it first |
