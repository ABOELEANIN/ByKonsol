# Test coverage

Made by `npm run test:reach`; do not edit by hand. Every line of `src` that has something to run counts, also in files no test
opens. "Unit" are the Vitest tests, "browser" the signed-in screens on a rebuilt database (`tests/screens`). A line that ran is
not yet a line that is checked: how well the rules are checked is measured by the mutation tests (TESTING_STRATEGY.md).

- Lines reached by either: **91.1%** (goal 90%)
- Branches reached by the unit tests alone: **35.2%** (goal 85%)

| Part                     | Lines |  Unit | Browser | Either |
| ------------------------ | ----: | ----: | ------: | -----: |
| src                      |    32 |   75% |   84.4% |  93.8% |
| src/app                  |  2289 | 70.5% |   37.2% |  96.1% |
| src/components           |   426 | 25.6% |     89% |  91.3% |
| src/features/access      |   476 | 22.9% |     91% |  93.5% |
| src/features/account     |   107 | 18.7% |   92.5% |  94.4% |
| src/features/admin       |   860 | 34.5% |   88.6% |  91.5% |
| src/features/appearance  |   320 | 67.2% |   86.3% |  96.6% |
| src/features/company     |  1378 | 15.3% |   87.2% |  90.3% |
| src/features/contracts   |   115 |   13% |   66.1% |  69.6% |
| src/features/customs     |   815 | 32.6% |   69.9% |  79.6% |
| src/features/dashboard   |     2 |    0% |      0% |     0% |
| src/features/director    |   403 |  4.2% |   88.6% |  89.8% |
| src/features/documents   |   698 |   49% |   70.1% |  86.5% |
| src/features/flows       |  2612 | 37.1% |     77% |  86.8% |
| src/features/intel       |   320 | 96.3% |    7.2% |  96.3% |
| src/features/items       |  1284 |   22% |   83.2% |  86.3% |
| src/features/master-data |   645 | 17.7% |   84.8% |  86.8% |
| src/features/messaging   |  1971 | 56.3% |   61.1% |  89.5% |
| src/features/my-map      |  3679 | 61.5% |   83.6% |  94.6% |
| src/features/navigation  |   497 | 38.8% |   79.5% |    93% |
| src/features/orders      |  1559 | 52.5% |   75.5% |  93.9% |
| src/features/partners    |   554 | 12.5% |   81.2% |  84.8% |
| src/features/platform    |  1013 | 25.7% |   80.2% |  85.7% |
| src/features/reports     |   147 |    0% |   96.6% |  96.6% |
| src/features/shipments   |   748 | 26.7% |   87.8% |  92.1% |
| src/features/signup      |   492 | 49.4% |   75.6% |  88.8% |
| src/features/work        |   797 | 51.6% |   80.3% |  96.2% |
| src/infra                |  1291 | 83.6% |   85.3% |  96.4% |
| src/lib                  |    39 | 51.3% |   89.7% |  89.7% |
| src/shared               |   866 | 37.8% |   90.1% |  93.4% |
| src/types                |     0 |    0% |      0% |     0% |
| **all**                  | 26435 |   45% |   75.7% |  91.1% |

## Files with the most lines no test reaches

| File                                                            | Lines |
| --------------------------------------------------------------- | ----: |
| src/features/my-map/components/useFlatMap.ts                    |    30 |
| src/infra/cache/bcache.ts                                       |    24 |
| src/features/signup/components/RecoveryEmailPanel.tsx           |    21 |
| src/features/master-data/components/CompanyColumns.tsx          |    20 |
| src/features/flows/components/FlowAI.tsx                        |    18 |
| src/app/(dashboard)/dashboard/page.tsx                          |    16 |
| src/features/flows/components/AiRecipients.tsx                  |    16 |
| src/features/flows/components/FlowDrawers.tsx                   |    16 |
| src/features/flows/components/NodeActions.tsx                   |    16 |
| src/features/my-map/components/useMapSetup.ts                   |    16 |
| src/features/my-map/components/useMyMap.ts                      |    16 |
| src/features/navigation/components/menuEditor/MenuRow.tsx       |    16 |
| src/features/company/components/Features.tsx                    |    15 |
| src/features/customs/components/custody/custody-tables.tsx      |    15 |
| src/features/master-data/components/masterTablesShared.tsx      |    15 |
| src/features/messaging/components/EmailSetupClient.tsx          |    15 |
| src/features/my-map/components/state/useMapMoves.ts             |    15 |
| src/features/platform/components/website/editor/BrowserTab.tsx  |    15 |
| src/features/customs/components/declaration/DeclarationHead.tsx |    14 |
| src/features/flows/components/FormBuilder.tsx                   |    14 |
| src/features/items/components/setup/RoutingsTab.tsx             |    14 |
| src/features/partners/components/list/ReviewList.tsx            |    14 |
| src/features/documents/components/useDocsLibrary.ts             |    13 |
| src/features/documents/components/letterhead/Signature.tsx      |    13 |
| src/features/flows/components/NodeStep.tsx                      |    13 |

The database has its own tests, which run its functions inside PostgreSQL and are not counted here: see `tests/db/README.md`.
