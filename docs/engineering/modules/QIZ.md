<!-- Made by `npm run scorecard` from functional.json. Do not edit by hand. -->

# QIZ: Qualifying industrial zones

Goods that enter the United States free of duty when enough of their value comes from the zone, Israel and the United States.

**1.0 of 10** (before: 0.0). Measured 2026-12-24 on the branch of releases 1 to 4 (guarantees and claims, zones, proof of origin, landed cost), tested, not live, before that at commit `eeaeb7b`. Self-assessed: this is not a certification.

- Tables: `goods_services.origin_rule`, `goods_services.origin_scheme`, `cst.reg_source`
- Code: `src/features/claims/components/Sources.tsx`

## Database

| Id    | Requirement                                                 | Status | Evidence                      | Still open                                   |
| ----- | ----------------------------------------------------------- | ------ | ----------------------------- | -------------------------------------------- |
| QIZ-1 | Factories, periods, shares per period and evidence are kept | FAILED | Only the module switch exists | Tables for factories, quarters and purchases |

## Logic

| Id    | Requirement                                                          | Status | Evidence  | Still open                     |
| ----- | -------------------------------------------------------------------- | ------ | --------- | ------------------------------ |
| QIZ-2 | Shares above, at and below the limit, with missing or ended evidence | FAILED | Not built | Scenario 3 with invented rules |

## Regulatory basis

| Id    | Requirement              | Status  | Evidence                                     | Still open                                                     |
| ----- | ------------------------ | ------- | -------------------------------------------- | -------------------------------------------------------------- |
| QIZ-3 | The shares have a source | PARTIAL | trade.gov/qiz-egypt: 35 %, 10.5 % and 11.7 % | How periods are counted; talks of 2026 about the Israeli share |

## Automation

| Id    | Requirement                   | Status | Evidence  | Still open            |
| ----- | ----------------------------- | ------ | --------- | --------------------- |
| QIZ-4 | Warning before a period fails | FAILED | Not built | After the calculation |

## Reports

| Id    | Requirement             | Status | Evidence  | Still open            |
| ----- | ----------------------- | ------ | --------- | --------------------- |
| QIZ-5 | Statement of one period | FAILED | Not built | After the calculation |

## Tests

| Id    | Requirement | Status | Evidence  | Still open            |
| ----- | ----------- | ------ | --------- | --------------------- |
| QIZ-6 | Scenario 3  | FAILED | Not built | After the calculation |
