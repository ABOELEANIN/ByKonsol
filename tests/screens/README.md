# Screen tests

They open the main screens as a visitor, a Logistics Manager, a Portal Admin and an internal user, in the dark and the light
theme. A screen must open without an error and pass the automatic accessibility rules (WCAG 2.2 A and AA, axe-core). Two tests
use the keyboard only: signing in, and the side menu with a visible focus.

The screens talk to a real database, built from `supabase/` and filled with the invented people and orders of
`tests/db/process`. `backend.mjs` starts the same data API as Supabase (PostgREST) and stands in for the sign-in service. So
the access rules are the real ones, and nothing is live data.

```bash
scripts/db/rebuild.sh                                  # an empty PostgreSQL 17, see supabase/README.md
export NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy
npm run build
POSTGREST=/path/to/postgrest npm run test:screens      # https://github.com/PostgREST/postgrest/releases (v14.1)
```

The globe of My MAP loads its library from `cdn.jsdelivr.net`. Where that site is blocked, take the same packages from npm and say
where they are: a folder with `cesium@1.148.1`, `world-atlas@2.0.2` and `leaflet@1.9.4` (each `npm pack`, unpacked), and
`MAP_LIBRARIES=/that/folder`.

The satellite pictures are one blue point here, not the ones of NASA, and the background download of the map (`public/map-sw.js`) is off:
the speed of a test must not hang on another site. The download has its own tests in `tests/unit`.

A new screen: add its address to `SCREENS` in `screens.spec.ts`.

## Pictures

`npm run test:pictures` compares the main screens with the pictures in `tests/pictures/look`: dark, light, Arabic and phone. A
change of more than 0.2% of the points fails, which is about one button. After an intended change of the look, run it with
`-- --update-snapshots`, look at the new pictures and commit them. When the check fails on GitHub, the run keeps the old picture,
the new one and the difference for 7 days ("pictures").
The fonts come from `tests/pictures/fonts` (DejaVu), not from the computer or the internet, so the pictures are the same everywhere.

## What a program cannot check

The rules find about half of the accessibility problems. Once per quarter, or after a new main screen, a person checks with a
screen reader (NVDA or VoiceOver): the sign-in, creating a shipment, completing a step, and an order with two lines. Write the
result in the private compliance records.

## Colours

Text in an accent colour gets a readable shade in every theme by itself (`src/features/appearance/lib/textColors.ts`). When you
use a new accent colour for text, add it to `TEXT_ACCENTS` there and run `npx vitest run -u`.
