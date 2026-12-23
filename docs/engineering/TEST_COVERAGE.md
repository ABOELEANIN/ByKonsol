# Test coverage

Made by `npm run test:reach`; do not edit by hand. Every line of `src` that has something to run counts, also in files no test
opens. "Unit" are the Vitest tests, "browser" the signed-in screens on a rebuilt database (`tests/screens`). A line that ran is
not yet a line that is checked: how well the rules are checked is measured by the mutation tests (TESTING_STRATEGY.md).

- Lines reached by either: **65%** (goal 90%)
- Branches reached by the unit tests alone: **25.9%** (goal 85%)

| Part                     | Lines |  Unit | Browser | Either |
| ------------------------ | ----: | ----: | ------: | -----: |
| src                      |    32 |   75% |   71.9% |  93.8% |
| src/app                  |  2263 | 68.8% |   23.1% |  84.4% |
| src/components           |   436 |    5% |   33.3% |  36.7% |
| src/features/access      |   482 |    0% |   46.5% |  46.5% |
| src/features/account     |   111 |   18% |   57.7% |  70.3% |
| src/features/admin       |   874 | 22.1% |     65% |  69.9% |
| src/features/appearance  |   319 | 28.5% |   34.8% |  52.7% |
| src/features/company     |  1406 |   10% |   67.2% |  70.2% |
| src/features/contracts   |   116 | 12.9% |     19% |  26.7% |
| src/features/customs     |   836 |  8.6% |   54.1% |  56.5% |
| src/features/dashboard   |     2 |    0% |      0% |     0% |
| src/features/director    |   412 |  4.1% |   50.5% |  52.7% |
| src/features/documents   |   718 |  6.8% |   54.3% |  57.2% |
| src/features/flows       |  2596 |   17% |   49.4% |  57.4% |
| src/features/intel       |   320 | 96.3% |    7.2% |  96.3% |
| src/features/items       |  1310 |  6.3% |     64% |  65.9% |
| src/features/master-data |   659 | 17.6% |   59.5% |  65.4% |
| src/features/messaging   |  2000 | 30.6% |   42.6% |  64.5% |
| src/features/my-map      |  3669 | 47.9% |     20% |  63.3% |
| src/features/navigation  |   509 | 26.5% |   61.7% |    75% |
| src/features/orders      |  1596 | 35.3% |   50.6% |  70.1% |
| src/features/partners    |   574 |  4.5% |     57% |  60.5% |
| src/features/platform    |  1020 |  7.5% |   39.4% |  42.7% |
| src/features/reports     |   152 |    0% |   73.7% |  73.7% |
| src/features/shipments   |   760 | 18.3% |   47.2% |  54.2% |
| src/features/signup      |   502 | 21.3% |   35.5% |  47.8% |
| src/features/work        |   800 | 38.1% |   55.5% |  73.6% |
| src/infra                |  1273 | 69.8% |   58.4% |    87% |
| src/lib                  |    39 | 48.7% |   71.8% |  74.4% |
| src/shared               |   877 | 25.5% |   52.9% |  62.5% |
| **all**                  | 26663 |   30% |   44.9% |    65% |

## Files with the most lines no test reaches

| File                                                     | Lines |
| -------------------------------------------------------- | ----: |
| src/features/my-map/lib/globe.ts                         |   492 |
| src/features/my-map/components/useFlatMap.ts             |   112 |
| src/features/platform/components/website/LoginEditor.tsx |    79 |
| src/features/signup/components/OnboardingClient.tsx      |    78 |
| src/infra/i18n/AutoTranslate.tsx                         |    77 |
| src/shared/ui/table/headerEvents.ts                      |    77 |
| src/features/my-map/components/Replay.tsx                |    75 |
| src/features/company/components/Features.tsx             |    74 |
| src/features/access/components/ActAsExtras.tsx           |    71 |
| src/features/access/components/SessionGuard.tsx          |    71 |
| src/features/platform/components/legal/LegalSources.tsx  |    69 |
| src/features/flows/components/canvas/useCanvasPointer.ts |    65 |
| src/features/my-map/lib/mapSource.ts                     |    65 |
| src/features/appearance/components/AppearanceCard.tsx    |    63 |
| src/features/orders/components/OrderEntry.tsx            |    62 |
| src/features/work/components/Lookup.tsx                  |    61 |
| src/features/shipments/components/ToolRunForm.tsx        |    60 |
| src/features/my-map/components/TruckRouteClient.tsx      |    59 |
| src/features/appearance/lib/useAppearance.ts             |    55 |
| src/features/messaging/components/useInbox.ts            |    55 |
| src/features/my-map/components/useMapSetup.ts            |    55 |
| src/features/messaging/hooks/useConnectForm.ts           |    54 |
| src/features/orders/components/OrderLinks.tsx            |    53 |
| src/features/flows/components/flowShared.tsx             |    52 |
| src/features/my-map/components/useGlobeMap.ts            |    51 |

The database has its own tests, which run its functions inside PostgreSQL and are not counted here: see `tests/db/README.md`.
