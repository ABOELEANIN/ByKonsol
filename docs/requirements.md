# Requirements register

The lasting requirements of ByKonsol, each with where it is met and how it is checked (ISO/IEC/IEEE 12207
requirements definition and traceability). Add a row when the owner states a new lasting need; link the
pull request that meets it. Started 2026-12-21.

| Id    | Requirement                                                                                               | Source              | Met by                                                                | Checked by                          |
| ----- | --------------------------------------------------------------------------------------------------------- | ------------------- | --------------------------------------------------------------------- | ----------------------------------- |
| R-001 | Handle Foreign Inbound, Local Inbound, Foreign Outbound and Local Outbound shipments (FIN, LIN, FOU, LOU) | Owner, project goal | Process templates and flows (`features/flows`, `features/shipments`)  | Owner check on the test site        |
| R-002 | Work with all approved logistics service providers, digital or not                                        | Owner               | Partners area, e-mail and WhatsApp messaging, API switches            | Owner check                         |
| R-003 | Each portal customer organization sees only its own data and its shared shipments                         | Owner               | Row level security ([ADR 0003](adr/0003-database-enforces-access.md)) | Per-persona RLS check (plan step 3) |
| R-004 | Every interface text in 12 languages (en, ar, tr, fr, es, zh-CN, de, hi, pt, ja, ru, ko)                  | Owner 2026-12-15    | [ADR 0004](adr/0004-twelve-languages.md)                              | `npm run i18n:check` in CI; DB rows |
| R-005 | Changes reach production only after the owner says "go live"                                              | Owner 2026-12-09    | [ADR 0005](adr/0005-test-site-then-go-live.md)                        | Deployment record                   |
| R-006 | Administrators sign in with two-factor authentication                                                     | Owner 2026-12-21    | TOTP 2FA, `public.fn_aal2_ok`                                         | Security recheck                    |
| R-007 | International codes for countries, currencies, units, ports, Incoterms                                    | Owner 2026-12-15    | `md.*` tables and check triggers                                      | DB triggers reject wrong codes      |
| R-008 | In-app documentation updates itself with every change                                                     | Owner 2026-12-19    | `public.fn_app_change_note`, nightly doc watcher                      | Change notes per go-live            |
| R-009 | Follow ISO/IEC 25010, ISO/IEC/IEEE 12207, ISO/IEC 5055, ISO/IEC 27034, NIST SSDF, OWASP ASVS 5.0          | Owner 2026-12-21    | Compliance pages, kept outside this repo                              | Quarterly self-assessment           |
