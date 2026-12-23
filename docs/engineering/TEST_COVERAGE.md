# Test coverage

Made by `npm run test:reach`; do not edit by hand. Every line of `src` that has something to run counts, also in files no test
opens. "Unit" are the Vitest tests, "browser" the signed-in screens on a rebuilt database (`tests/screens`). A line that ran is
not yet a line that is checked: how well the rules are checked is measured by the mutation tests (TESTING_STRATEGY.md).

- Lines reached by either: **43.2%** (goal 90%)
- Branches reached by the unit tests alone: **14.7%** (goal 85%)

| Part                     | Lines |  Unit | Browser | Either |
| ------------------------ | ----: | ----: | ------: | -----: |
| src                      |    32 |   75% |   53.1% |    75% |
| src/app                  |  2115 | 15.8% |   19.4% |  29.6% |
| src/components           |   436 |  4.6% |   33.3% |  36.2% |
| src/features/access      |   480 |    0% |     46% |    46% |
| src/features/account     |   111 |   18% |   56.8% |  68.5% |
| src/features/admin       |   874 | 22.1% |   65.3% |  70.3% |
| src/features/appearance  |   319 | 28.5% |   34.5% |  52.4% |
| src/features/company     |  1375 |  9.2% |   63.8% |    66% |
| src/features/customs     |   836 |  8.6% |   53.1% |  55.6% |
| src/features/dashboard   |     2 |    0% |      0% |     0% |
| src/features/director    |   397 |  4.3% |   33.8% |    36% |
| src/features/documents   |   720 |  6.8% |   54.4% |  57.4% |
| src/features/flows       |  2513 | 15.9% |   21.2% |  32.7% |
| src/features/intel       |   316 |  9.8% |    7.3% |   9.8% |
| src/features/items       |  1290 |  5.7% |   11.1% |    16% |
| src/features/master-data |   624 |   13% |   42.1% |  48.2% |
| src/features/messaging   |  1563 | 18.2% |   42.8% |  52.5% |
| src/features/my-map      |  3601 | 11.1% |   18.9% |  26.4% |
| src/features/navigation  |   509 | 24.8% |   61.9% |  73.5% |
| src/features/orders      |  1561 | 34.9% |   13.3% |  45.3% |
| src/features/partners    |   572 |  3.1% |   49.1% |  51.4% |
| src/features/platform    |  1017 |  7.3% |   35.1% |  38.1% |
| src/features/reports     |   126 |    0% |   24.6% |  24.6% |
| src/features/shipments   |   694 | 17.7% |     28% |    37% |
| src/features/signup      |   501 | 17.2% |   17.4% |  29.3% |
| src/features/work        |   743 | 35.4% |     35% |  53.4% |
| src/infra                |  1251 | 47.1% |     58% |  75.3% |
| src/lib                  |    39 | 48.7% |   71.8% |  74.4% |
| src/shared               |   840 |   22% |     49% |  58.5% |
| **all**                  | 25457 | 16.7% |   33.8% |  43.2% |

## Files with the most lines no test reaches

| File                                                     | Lines |
| -------------------------------------------------------- | ----: |
| src/features/my-map/lib/globe.ts                         |   492 |
| src/features/my-map/lib/closeup.ts                       |   489 |
| src/features/my-map/lib/closeupScene.ts                  |   282 |
| src/features/my-map/lib/world3d-vehicles.ts              |   186 |
| src/features/my-map/lib/world3d-models.ts                |   158 |
| src/app/api/flow/ai/route.ts                             |   151 |
| src/app/api/email/folders/route.ts                       |   133 |
| src/features/platform/components/website/LoginEditor.tsx |   116 |
| src/features/flows/components/FlowAI.tsx                 |   115 |
| src/features/flows/components/FlowDebug.tsx              |   115 |
| src/app/api/admin/logins/route.ts                        |   113 |
| src/features/my-map/components/useFlatMap.ts             |   112 |
| src/features/my-map/lib/world3d-geo.ts                   |   112 |
| src/features/signup/components/OnboardingClient.tsx      |   109 |
| src/features/work/components/FieldInput.tsx              |   100 |
| src/features/partners/components/PartnerDataClient.tsx   |    99 |
| src/features/work/components/Lookup.tsx                  |    96 |
| src/infra/cache/mapcache.ts                              |    95 |
| src/features/my-map/lib/world3d-parts.ts                 |    94 |
| src/features/reports/components/ReportsClient.tsx        |    94 |
| src/features/messaging/lib/imap.ts                       |    93 |
| src/features/flows/components/canvas/useCanvasPointer.ts |    90 |
| src/features/master-data/components/ImportDrawer.tsx     |    90 |
| src/features/flows/components/AssignmentsClient.tsx      |    87 |
| src/features/company/components/Features.tsx             |    85 |

The database has its own tests, which run its functions inside PostgreSQL and are not counted here: see `tests/db/README.md`.
