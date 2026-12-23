# Test coverage

Made by `npm run test:reach`; do not edit by hand. Every line of `src` that has something to run counts, also in files no test
opens. "Unit" are the Vitest tests, "browser" the signed-in screens on a rebuilt database (`tests/screens`). A line that ran is
not yet a line that is checked: how well the rules are checked is measured by the mutation tests (TESTING_STRATEGY.md).

- Lines reached by either: **49.2%** (goal 90%)
- Branches reached by the unit tests alone: **20.7%** (goal 85%)

| Part                     | Lines |  Unit | Browser | Either |
| ------------------------ | ----: | ----: | ------: | -----: |
| src                      |    32 |   75% |   71.9% |  93.8% |
| src/app                  |  2120 | 67.5% |   22.5% |  83.2% |
| src/components           |   436 |    5% |   33.3% |  36.7% |
| src/features/access      |   482 |    0% |   46.3% |  46.3% |
| src/features/account     |   111 |   18% |   56.8% |  68.5% |
| src/features/admin       |   874 | 22.1% |   65.1% |    70% |
| src/features/appearance  |   319 | 28.5% |   34.5% |  52.4% |
| src/features/company     |  1375 | 10.1% |   63.9% |  66.9% |
| src/features/customs     |   836 |  8.6% |   53.2% |  55.5% |
| src/features/dashboard   |     2 |    0% |      0% |     0% |
| src/features/director    |   396 |  4.3% |   34.6% |  36.9% |
| src/features/documents   |   718 |  6.8% |   54.6% |  57.5% |
| src/features/flows       |  2535 | 16.6% |   24.2% |  35.7% |
| src/features/intel       |   316 | 10.4% |    7.3% |  10.4% |
| src/features/items       |  1307 |  6.4% |   11.8% |  16.9% |
| src/features/master-data |   626 | 12.9% |     42% |  48.1% |
| src/features/messaging   |  1567 | 25.8% |   42.8% |  59.9% |
| src/features/my-map      |  3600 | 11.1% |   18.9% |  26.4% |
| src/features/navigation  |   509 | 26.5% |   61.9% |  75.2% |
| src/features/orders      |  1579 | 34.4% |     13% |  44.6% |
| src/features/partners    |   572 |  3.1% |   49.3% |  51.6% |
| src/features/platform    |  1022 |  7.7% |   39.5% |  42.9% |
| src/features/reports     |   152 |    0% |   21.1% |  21.1% |
| src/features/shipments   |   710 | 17.3% |   32.7% |  41.4% |
| src/features/signup      |   501 | 21.4% |   33.1% |  45.5% |
| src/features/work        |   757 | 36.6% |   34.9% |  53.9% |
| src/infra                |  1254 | 47.4% |   58.9% |  75.8% |
| src/lib                  |    39 | 48.7% |   71.8% |  74.4% |
| src/shared               |   872 |   25% |   49.5% |  60.4% |
| **all**                  | 25619 | 21.8% |     35% |  49.2% |

## Files with the most lines no test reaches

| File                                                     | Lines |
| -------------------------------------------------------- | ----: |
| src/features/my-map/lib/globe.ts                         |   492 |
| src/features/my-map/lib/closeup.ts                       |   489 |
| src/features/my-map/lib/closeupScene.ts                  |   282 |
| src/features/my-map/lib/world3d-vehicles.ts              |   186 |
| src/features/my-map/lib/world3d-models.ts                |   158 |
| src/features/flows/components/FlowAI.tsx                 |   121 |
| src/features/flows/components/FlowDebug.tsx              |   118 |
| src/features/my-map/components/useFlatMap.ts             |   112 |
| src/features/my-map/lib/world3d-geo.ts                   |   112 |
| src/features/work/components/FieldInput.tsx              |   101 |
| src/features/partners/components/PartnerDataClient.tsx   |    99 |
| src/features/work/components/Lookup.tsx                  |    96 |
| src/infra/cache/mapcache.ts                              |    95 |
| src/features/my-map/lib/world3d-parts.ts                 |    94 |
| src/features/flows/components/canvas/useCanvasPointer.ts |    90 |
| src/features/master-data/components/ImportDrawer.tsx     |    90 |
| src/features/company/components/Features.tsx             |    85 |
| src/infra/cache/bcache.ts                                |    82 |
| src/features/orders/components/OrderLinks.tsx            |    81 |
| src/features/orders/hooks/useOrderImport.ts              |    81 |
| src/features/master-data/components/CompanyColumns.tsx   |    80 |
| src/features/intel/lib/connectors/awc.ts                 |    79 |
| src/features/items/components/setup/useDetailsTab.tsx    |    79 |
| src/features/platform/components/website/LoginEditor.tsx |    79 |
| src/features/orders/components/OrderEntry.tsx            |    78 |

The database has its own tests, which run its functions inside PostgreSQL and are not counted here: see `tests/db/README.md`.
