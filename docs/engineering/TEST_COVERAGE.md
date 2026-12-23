# Test coverage

Made by `npm run test:reach`; do not edit by hand. Every line of `src` that has something to run counts, also in files no test
opens. "Unit" are the Vitest tests, "browser" the signed-in screens on a rebuilt database (`tests/screens`). A line that ran is
not yet a line that is checked: how well the rules are checked is measured by the mutation tests (TESTING_STRATEGY.md).

- Lines reached by either: **82.5%** (goal 90%)
- Branches reached by the unit tests alone: **25.9%** (goal 85%)

| Part                     | Lines |  Unit | Browser | Either |
| ------------------------ | ----: | ----: | ------: | -----: |
| src                      |    32 |   75% |   65.6% |    75% |
| src/app                  |  2264 | 68.6% |   30.6% |  91.5% |
| src/components           |   426 |  5.2% |   60.1% |  62.9% |
| src/features/access      |   476 |    0% |   64.1% |  64.1% |
| src/features/account     |   107 | 18.7% |   93.5% |  94.4% |
| src/features/admin       |   851 | 22.7% |   84.4% |  85.5% |
| src/features/appearance  |   317 | 28.4% |   45.4% |  63.7% |
| src/features/company     |  1372 | 10.2% |   86.2% |    88% |
| src/features/contracts   |   115 |   13% |   66.1% |  69.6% |
| src/features/customs     |   802 |    9% |   66.6% |  67.7% |
| src/features/dashboard   |     2 |    0% |      0% |     0% |
| src/features/director    |   403 |  4.2% |   62.3% |  64.5% |
| src/features/documents   |   697 |    7% |   65.1% |  67.3% |
| src/features/flows       |  2596 |   17% |     72% |  75.5% |
| src/features/intel       |   320 | 96.3% |    7.5% |  96.3% |
| src/features/items       |  1276 |  6.5% |   78.8% |  79.6% |
| src/features/master-data |   645 | 17.7% |   77.4% |  80.5% |
| src/features/messaging   |  1959 | 31.2% |   56.8% |  78.8% |
| src/features/my-map      |  3676 | 47.8% |   83.8% |  91.8% |
| src/features/navigation  |   497 | 26.8% |   76.5% |  86.9% |
| src/features/orders      |  1558 | 35.9% |   74.5% |  87.1% |
| src/features/partners    |   554 |  4.7% |   81.6% |  81.9% |
| src/features/platform    |   995 |  8.3% |   63.7% |  66.4% |
| src/features/reports     |   147 |    0% |   96.6% |  96.6% |
| src/features/shipments   |   749 | 17.6% |   83.8% |  85.4% |
| src/features/signup      |   489 | 21.9% |   65.4% |    74% |
| src/features/work        |   792 |   38% |   72.9% |  86.4% |
| src/infra                |  1283 | 70.4% |   83.2% |  92.9% |
| src/lib                  |    39 | 48.7% |   82.1% |  82.1% |
| src/shared               |   867 | 25.5% |   85.4% |    88% |
| src/types                |     0 |    0% |      0% |     0% |
| **all**                  | 26306 | 30.4% |   70.2% |  82.5% |

## Files with the most lines no test reaches

| File                                                         | Lines |
| ------------------------------------------------------------ | ----: |
| src/features/my-map/lib/globe.ts                             |    96 |
| src/features/access/components/ActAsExtras.tsx               |    65 |
| src/features/appearance/components/AppearanceCard.tsx        |    61 |
| src/features/platform/components/website/LoginEditor.tsx     |    52 |
| src/features/flows/components/flowShared.tsx                 |    47 |
| src/features/director/components/DirectorForms.tsx           |    46 |
| src/components/landing/AssistantWidget.tsx                   |    43 |
| src/features/documents/components/DocSettingsClientParts.tsx |    42 |
| src/features/appearance/lib/useAppearance.ts                 |    41 |
| src/features/master-data/components/RowDrawer.tsx            |    41 |
| src/features/messaging/components/useInbox.ts                |    41 |
| src/features/flows/components/NewTemplate.tsx                |    40 |
| src/features/platform/components/website/AssistantPanel.tsx  |    40 |
| src/features/work/components/Lookup.tsx                      |    39 |
| src/features/admin/components/SuperSettingsClient.tsx        |    38 |
| src/features/documents/lib/doc-letterhead.ts                 |    37 |
| src/app/account/password/page.tsx                            |    36 |
| src/features/customs/hooks/useCustody.ts                     |    36 |
| src/features/access/components/InternalAs.tsx                |    33 |
| src/features/signup/components/ResetClient.tsx               |    33 |
| src/features/work/components/FormGrid.tsx                    |    33 |
| src/infra/i18n/AutoTranslate.tsx                             |    33 |
| src/features/director/components/LmLdClient.tsx              |    31 |
| src/shared/ui/PortPicker.tsx                                 |    31 |
| src/app/auth/callback/route.ts                               |    30 |

The database has its own tests, which run its functions inside PostgreSQL and are not counted here: see `tests/db/README.md`.
