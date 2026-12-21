# ByKonsol app

The ByKonsol logistics portal: Next.js 15 (App Router, React 19) on Vercel, with Supabase (Postgres, auth,
storage) as the back end. Production: https://bykonsol.vercel.app · Test: https://bykonsol-test.vercel.app

## Run it locally

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run dev                  # http://localhost:3000
```

| Command              | What it does                                                                           |
| -------------------- | -------------------------------------------------------------------------------------- |
| `npm run dev`        | Local development server                                                               |
| `npm run build`      | Production build (what Vercel runs)                                                    |
| `npm run format`     | Format every file (Prettier, settings in `.prettierrc.json`)                           |
| `npm run i18n:check` | List interface texts missing in a built-in language                                    |
| `npx tsc --noEmit`   | Type check                                                                             |
| `npm run lint`       | Code checks (ESLint, settings in `eslint.config.mjs`)                                  |
| `npm run db:types`   | Rebuild `src/lib/supabase/database.types.ts` from `scripts/db-types/` (see its README) |

## Folder guide

```
src/
  app/                      Pages and API routes (Next.js App Router: the folder path is the URL)
    (auth)/login/           Sign-in page
    (dashboard)/            Every signed-in screen, one folder per menu entry
      orders/  shipments/  stakeholders/  customs/  my-map/  templates/  settings/ ...
      admin/                Company admin screens (items, master data, access, tools ...)
      platform/             Portal Super Admin screens (companies, website, menu, learning ...)
    api/                    Server endpoints (email, WhatsApp, intel feeds, AI assistant, flows ...)
    layout.tsx  page.tsx    Root layout and the public landing page
  components/               Building blocks used by several screens, grouped by feature
    ui/                     Shared look: kit.tsx (buttons, inputs, colours), Sidebar, tables, pickers
    portal/  items/  orders/  customs/  email/  settings/  landing/  login/  master/
  lib/                      Code without screens
    supabase/               Supabase clients for the browser (client.ts) and the server (server.ts)
    i18n/                   Languages: messages.ts, AutoTranslate.tsx, dict/<lang>.json
    email/  intel/          Mail (IMAP/SMTP, Google/Microsoft) and aviation/maritime data connectors
    format.ts  modules.ts  item-name.ts  me.ts ...   Small shared helpers
  middleware.ts             Session refresh and sign-in redirect for every request
api/xls2csv.py              Python function (Excel to CSV) used by order import
public/                     Static files: PWA icons and manifest, map service worker
scripts/                    Maintenance scripts (i18n check)
```

Rules of thumb:

- A screen lives in `src/app/(dashboard)/<menu>/`: `page.tsx` loads data on the server and a `*Client.tsx`
  file holds the interactive part.
- Code used by two or more screens goes to `src/components/<feature>/` (screens) or `src/lib/` (no screen).
- Constants used by server pages (no `'use client'`) must live in `src/lib/`, not in a `'use client'` file.
- The database does the access checks (row level security and `fn_*` functions). The app never relies on
  hiding a button for security.

## Architecture and how to contribute

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): context, modules, data access, languages and quality measures.
- [`docs/adr/`](docs/adr/README.md): the decisions behind the structure, one file each.
- [`CONTRIBUTING.md`](CONTRIBUTING.md): branches, commit message format, the checklist before a pull request.

## Languages (12)

English is the key. Every interface text is written in English in the code and translated at run time:

- `src/lib/i18n/dict/<lang>.json`: built-in translations for ar, tr, fr, es and zh-CN. Only the viewer's
  language is downloaded.
- de, hi, pt, ja, ru and ko, plus every name people type in (departments, items ...), come from the database
  (`public.name_translations`) and are cached in the browser.
- **Every change must add its new texts in all 12 languages.** Run `npm run i18n:check` before you commit.
  Mark anything that must never be translated with `translate="no"` (for example the logo).

## Environment variables

| Name                                                                        | Used for                                   |
| --------------------------------------------------------------------------- | ------------------------------------------ |
| `NEXT_PUBLIC_SUPABASE_URL`                                                  | Supabase project address                   |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or `NEXT_PUBLIC_SUPABASE_ANON_KEY`) | Public Supabase key                        |
| `SUPABASE_SECRET_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`)                      | Server-only admin key                      |
| `AI_GATEWAY_API_KEY`                                                        | AI assistant and flow AI                   |
| `WHATSAPP_*`                                                                | WhatsApp Business API                      |
| `INTEL_CRON_SECRET`                                                         | Protects the scheduled intel sync endpoint |
| `VALHALLA_URL`                                                              | Truck route engine (optional)              |

Never commit `.env*` files with real values.

## Automatic checks

Every push runs `.github/workflows/check.yml` on GitHub: database types up to date, type check, `i18n:check`, Prettier, ESLint, a
build and the smoke tests in `tests/` (Playwright: sign-in page, home page, and that orders, My MAP, custody and workflows send a
signed-out visitor to sign-in). Run them locally with `npm run build && npm run test:smoke`. A red cross on the commit means one of them failed; fix it before the change goes to the test site.

## Deploying

- Test first: deploy to a preview and point https://bykonsol-test.vercel.app at it.
- Production (https://bykonsol.vercel.app) only after the owner says **"go live"**.
- Vercel settings: install command `npm install`, build command `npm run build`, function region Dublin (dub1).
- Security headers are set in `vercel.json` (keep `frame-ancestors 'self'`: the mobile view frames the app).

## History

Until December 2026 the app was rebuilt on every deploy from a base archive plus about 180 patch steps.
The first commit in this repository is the exact source those steps produced. Everything since is
normal, reviewable commits.
