# Database of the test site

https://bykonsol-test.vercel.app has its own Supabase project, `ByKONSOL-test`, so a test never touches real data.
Everything in it is made up. Never copy organizations, people, orders or items from the live database into it.

| Part      | Where it comes from                                                                         |
| --------- | ------------------------------------------------------------------------------------------- |
| Structure | `supabase/schema/baseline.sql`, `outside.sql` (without its jobs) and `supabase/migrations`  |
| Lists     | public lists only: countries, ports, currencies, units, tariff headings, menu, screen texts |
| The rest  | [seed.sql](seed.sql): 4 organizations, 80 partners, 300 items, 240 orders, 30 shipments     |

**Accounts:** `superadmin`, `portaladmin`, `manager`, `purchaser`, `seller`, `warehouse`, `reader`, `delta` and `other`,
each `@example.com`. The seed gives them no password; the owner of the project keeps it.
`superadmin` and `portaladmin` have admin rights only after the code of an authenticator app, as in the live app
(`/security` sets it up). A check in SQL puts `"aal": "aal2"` in `request.jwt.claims`.

**Keep it up to date:** a migration goes to the test database first (Supabase `apply_migration` on `ByKONSOL-test`), then,
after the go-live, to the live database. Compare both with `audit.fn_schema_fingerprint_take()`.

**Nothing leaves it:** there are no keys for e-mail, WhatsApp or AI, and the jobs that send are not scheduled.

A free project pauses after about a week without use. Open it in Supabase and press Resume.
