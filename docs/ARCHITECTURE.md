# ByKonsol architecture

This file describes the ByKonsol app the way ISO/IEC/IEEE 42010 asks an architecture description to:
who cares about it, what they worry about, and one view per concern. Decisions with lasting effect are
recorded separately in [`docs/adr/`](adr/README.md).

Status: the code is grouped by business area since 22 Dec 2026 (see [ADR 0002](adr/0002-feature-folders.md)). What is left:
oversized functions and queries built outside `data/`, both counted in CI ([ADR 0011](adr/0011-structure-limits.md)).

**Architecture style: modular monolith.** One repository, one application, one database and one deploy, divided inside into
business modules with borders checked in CI. The reasons, the benefits and the comparison with microservices, a monorepo with
packages and an event-driven design are in [ADR 0015](adr/0015-modular-monolith.md).

## 1. Stakeholders and concerns

| Stakeholder                                          | Main concerns                                                                        |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Portal owner / Super Admin                           | Every portal customer's data is separate; changes reach production only on "go live" |
| Logistics Director / Logistics Manager (LD / LM)     | Shipments, orders and flows work in their language; pages load fast                  |
| Internal and external users (external organizations) | See only their own organization's and shared shipments                               |
| Developers (people and AI threads)                   | Find the code for an area quickly; change one area without breaking others           |

Quality goals follow ISO/IEC 25010 maintainability: modularity, reusability, analysability,
modifiability and testability. Each is measured in CI or in the quality report (section 6).

## 2. Context view

```
  Browser / installed PWA  ──HTTPS──►  Next.js app on Vercel (region dub1)
      │  IndexedDB cache                 │  pages (server components) + API routes
      │  map service worker              ▼
      └──────────────────────────►  Supabase (eu-west-1): Postgres, Auth, Storage
                                         │  row level security + fn_* functions
                                         ▼
       External services: e-mail (IMAP/SMTP, Google, Microsoft), WhatsApp Business API, WeCom,
       AI Gateway, aviation/maritime data APIs, Valhalla truck routing
```

- The browser talks to Supabase directly with the public key; **the database decides what each user may
  see and do** (row level security and `fn_*` functions). Hiding a button is never a security control
  ([ADR 0003](adr/0003-database-enforces-access.md)).
- Server-only work (mail sync, WhatsApp webhooks, AI calls, intel sync) runs in `src/app/api/**` route
  handlers with server-side secrets.

## 3. Module view (target)

```
src/
  app/                    URLs only: thin page.tsx / layout.tsx / route.ts
  features/<area>/        One folder per business area
    components/           Screen parts (PascalCase.tsx)
    data/                 Every .from() / .rpc() call of the area
    lib/                  Rules with no screen
    index.ts              Public entry; other root files (e.g. settings.ts) are extra public entries
    hooks/                React hooks of the area
  shared/ui/  shared/lib/ Look and small helpers used everywhere
  infra/                  supabase/ (clients, generated types), i18n/, cache/
```

Dependency rule (enforced by ESLint, `no-restricted-imports` in `eslint.config.mjs`):

1. `app/` may import `features/`, `shared/` and `infra/`.
2. A feature may import `shared/`, `infra/`, and another feature only through the files at that feature's root
   (`index.ts`, or a small extra entry such as `settings.ts` so a page does not download the whole area).
   Subfolders of a feature are private.
3. Inside a feature, only `data/` talks to the database or storage ([ADR 0006](adr/0006-data-access.md)).
4. `shared/` and `infra/` never import `features/`, `app/`, or the not-yet-moved `components/` and `lib/`.

| Area        | Holds                                                     | Moved  |
| ----------- | --------------------------------------------------------- | ------ |
| navigation  | Side menu, menu layout (app shell)                        | yes    |
| orders      | PO/SO entry, import, Excel, mapping                       | yes    |
| shipments   | Shipment pages, steps, documents, shared shipment card    | yes    |
| flows       | Process templates, flow builder, flow AI, step assignment | yes    |
| partners    | External organizations, parties, partner data             | yes    |
| customs     | Customs, custody, compliance, COO                         | yes    |
| items       | Item master, setup tabs, recipes (BOM)                    | yes    |
| my-map      | Map, globe, pins, replay, truck route                     | yes    |
| messaging   | E-mail, inbox, WhatsApp, WeCom                            | yes    |
| company     | Organisation, departments, people, functions, logins      | yes    |
| access      | Sessions, security, sign-in, MFA, act-as                  | yes    |
| platform    | Super Admin: website, menu, learning, legal               | yes    |
| intel       | Aviation and maritime data connectors                     | yes    |
| work        | My Portal: queue, step form, lookups, notifications       | yes    |
| director    | Logistics Director: my organizations, LM / LD             | yes    |
| account     | My profile, change password                               | yes    |
| admin       | Translations, integrations, tools, settings, sessions     | yes    |
| documents   | Documentation library, document settings                  | yes    |
| reports     | Report views                                              | yes    |
| master-data | Master data tables and editor                             | yes    |
| dashboard   | KPI overview (totals already in dashboard/data)           | partly |

Until an area is moved, its code is where the [README folder guide](../README.md#folder-guide) says.

## 4. Data-access view

- Clients: `createClient()` for the browser and the server, both typed with
  `src/infra/supabase/database.types.ts` (generated from `scripts/db-types/`, see its README).
- Every table, function or storage call of a moved area lives in `features/<area>/data/`
  ([ADR 0006](adr/0006-data-access.md), enforced by ESLint), so a database change touches one folder and
  can be tested without a screen. Data functions take the typed client `Db` (`src/infra/supabase/types.ts`)
  and return the Supabase query unchanged. Since step 16 (22 Dec 2026) this holds for all of `src/`: URL pages
  read through a feature's `pages.ts`, API routes through its `api.ts` (`AnyDb`), shared parts through
  `src/shared/data/` and sign-in through `src/infra/session/auth.ts`.
- Browser cache: lists that rarely change (items, partners, reference lists) are kept in IndexedDB
  (`bcache`) and refreshed in the background; map tiles are kept by `public/map-sw.js`.

## 5. Languages view

12 languages ([ADR 0004](adr/0004-twelve-languages.md)): English text in code is the key. The other 11
come from `src/infra/i18n/dict/*.json`; `npm run i18n:check` reads every text of the code and refuses a missing one. Names and
corrections made in the app come from `public.name_translations`. Texts people type come from `public.record_texts` (ADR 0013).

## 6. Quality measures (ISO/IEC 25010 maintainability)

| Sub-characteristic | Measure                                                       | Where checked             |
| ------------------ | ------------------------------------------------------------- | ------------------------- |
| Modularity         | Imports that break the dependency rule (target 0)             | ESLint                    |
| Reusability        | Duplicated code (target under 3%)                             | quality report (jscpd)    |
| Analysability      | Files over 1,000 lines (target falling each release)          | quality report            |
| Modifiability      | Files that call the database outside `data/` (target 0)       | ESLint                    |
| Analysability      | Functions over 150 lines, or over 100 without a reason (0)    | `npm run structure:check` |
| Modifiability      | Own queries outside `data/` through a table handle (target 0) | `npm run structure:check` |
| Performance        | Page and server speed as people get it (web vitals)           | `/admin/speed`            |
| Testability        | Smoke tests and unit tests passing; coverage of `data/`       | CI                        |

## 7. Standards and security

ByKonsol follows ISO/IEC 25010, ISO/IEC/IEEE 12207, ISO/IEC 5055, ISO/IEC 27034, NIST SP 800-218 and
OWASP ASVS 5.0 Level 2, self-assessed ([ADR 0007](adr/0007-standards-baseline.md)). The evidence per
standard, the security controls and the threat model are kept outside this public repository.
