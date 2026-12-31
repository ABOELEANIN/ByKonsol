# 0081. Every person sees dates and times in their own time zone

- Status: Accepted
- Date: 2026-12-30

## Context

The owner asked on 30 December 2026 that every user can set a time zone, and that the default is the zone of the country of the organization. Until then most pages used the zone of the device, the reports always used Cairo, and
some lists showed world time without saying so.

## Decision

- `public.users.time_zone` holds the choice, an IANA name. When it is empty, `public.fn_my_time_zone` gives the zone of the country of the organization, `md.cnt.time_zone`. A country with several zones has the one of its
  capital. Without a country the zone of the device counts. It is always the zone of the person who is signed in, also while they act as somebody else.
- The frame around the pages tells the browser the zone (`src/shared/ui/TimeZone.tsx`). `src/shared/lib/when.ts` is the only place that writes a date (`dayText`, `momentText`, `hourText`, `isoDay`, `isoMinute`) and that reads
  a date-and-time box (`toBox`, `fromBox`). The ESLint rule `local/own-zone` refuses other ways.
- A page made on the server does not know the browser. It uses `<When at={…} />`, which fills in the date once the page is open.
- What is saved does not change: moments stay in world time. A day without an hour, also when it is saved as midnight UTC, is a day of the calendar and is the same for every reader. Free days, demurrage, detention and storage
  are counted in the database and do not know the zone of the reader.
- The database counts its days in world time, so `current_date` is still yesterday between midnight and 02:00 in Cairo. A check that a day is not in the future asks `ops.fn_today()`: the day of the person who writes, and never
  before the day of world time.

## Consequences

Two people in different countries read different hours for the same moment, each the right one for them. A printed document names the zone behind its date. A place that has its own time, such as the port of a tracked container,
keeps it: the caller gives `timeZone`. A real moment at exactly midnight UTC is shown as a day without its hour. Mail and jobs of the server keep the zone they name.
