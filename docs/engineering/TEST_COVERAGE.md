# Test coverage

Made by `npm run test:reach`; do not edit by hand. Every line of `src` that has something to run counts, also in files no test
opens. "Unit" are the Vitest tests, "browser" the signed-in screens on a rebuilt database (`tests/screens`). A line that ran is
not yet a line that is checked: how well the rules are checked is measured by the mutation tests (TESTING_STRATEGY.md).

- Lines reached by either: **85.1%** (goal 90%)
- Branches reached by the unit tests alone: **25.9%** (goal 85%)

| Part                     | Lines |  Unit | Browser | Either |
| ------------------------ | ----: | ----: | ------: | -----: |
| src                      |    32 |   75% |   84.4% |  93.8% |
| src/app                  |  2270 | 68.4% |   35.9% |    94% |
| src/components           |   426 |  5.2% |   63.6% |  66.4% |
| src/features/access      |   476 |    0% |   76.9% |  76.9% |
| src/features/account     |   107 | 18.7% |   93.5% |  94.4% |
| src/features/admin       |   852 | 22.7% |   88.6% |  89.8% |
| src/features/appearance  |   317 | 28.4% |   45.4% |  63.7% |
| src/features/company     |  1372 | 10.2% |   86.2% |    88% |
| src/features/contracts   |   115 |   13% |   66.1% |  69.6% |
| src/features/customs     |   802 |    9% |   66.6% |  67.7% |
| src/features/dashboard   |     2 |    0% |      0% |     0% |
| src/features/director    |   403 |  4.2% |   88.6% |  89.8% |
| src/features/documents   |   698 |    7% |   70.1% |  72.2% |
| src/features/flows       |  2603 |   17% |   75.4% |  78.1% |
| src/features/intel       |   320 | 96.3% |    7.5% |  96.3% |
| src/features/items       |  1276 |  6.5% |     81% |  81.7% |
| src/features/master-data |   645 | 17.7% |   84.8% |  86.8% |
| src/features/messaging   |  1969 | 31.1% |   60.8% |  81.8% |
| src/features/my-map      |  3676 | 47.8% |   83.9% |  91.9% |
| src/features/navigation  |   497 | 26.8% |   77.9% |  86.9% |
| src/features/orders      |  1558 | 35.9% |   74.5% |  87.1% |
| src/features/partners    |   554 |  4.7% |   81.6% |  81.9% |
| src/features/platform    |  1000 |  8.3% |   71.8% |  74.5% |
| src/features/reports     |   147 |    0% |   96.6% |  96.6% |
| src/features/shipments   |   748 | 17.6% |   87.8% |  89.3% |
| src/features/signup      |   490 | 21.8% |   65.3% |  73.9% |
| src/features/work        |   797 | 37.8% |   80.3% |  90.6% |
| src/infra                |  1285 | 70.4% |   84.5% |  93.9% |
| src/lib                  |    39 | 48.7% |   82.1% |  82.1% |
| src/shared               |   869 | 25.7% |   89.2% |  91.3% |
| src/types                |     0 |    0% |      0% |     0% |
| **all**                  | 26345 | 30.4% |   73.4% |  85.1% |

## Files with the most lines no test reaches

| File                                                               | Lines |
| ------------------------------------------------------------------ | ----: |
| src/features/my-map/lib/globe.ts                                   |    92 |
| src/features/appearance/components/AppearanceCard.tsx              |    61 |
| src/features/flows/components/flowShared.tsx                       |    47 |
| src/features/appearance/lib/useAppearance.ts                       |    41 |
| src/features/messaging/components/useInbox.ts                      |    41 |
| src/features/documents/lib/doc-letterhead.ts                       |    37 |
| src/features/customs/hooks/useCustody.ts                           |    36 |
| src/app/mfa/page.tsx                                               |    35 |
| src/features/signup/components/ResetClient.tsx                     |    34 |
| src/components/landing/AssistantWidget.tsx                         |    33 |
| src/features/access/components/InternalAs.tsx                      |    33 |
| src/features/work/components/FormGrid.tsx                          |    33 |
| src/infra/i18n/AutoTranslate.tsx                                   |    33 |
| src/features/flows/components/canvas/useCanvasSelection.ts         |    30 |
| src/features/my-map/components/useFlatMap.ts                       |    30 |
| src/features/orders/hooks/useOrderActions.ts                       |    30 |
| src/features/signup/components/OnboardingClient.tsx                |    29 |
| src/features/flows/components/FlowDebug.tsx                        |    28 |
| src/features/orders/components/OrderEntry.tsx                      |    28 |
| src/features/platform/components/learning/overview/LegalDrawer.tsx |    27 |
| src/features/customs/hooks/useOrigin.ts                            |    26 |
| src/features/messaging/lib/google.ts                               |    26 |
| src/features/access/components/SessionGuard.tsx                    |    25 |
| src/features/messaging/lib/whatsapp.ts                             |    25 |
| src/features/platform/components/legal/LegalRegistry.tsx           |    25 |

The database has its own tests, which run its functions inside PostgreSQL and are not counted here: see `tests/db/README.md`.
