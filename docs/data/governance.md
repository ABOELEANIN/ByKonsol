# Data governance policy

ISO/IEC 38505-1 (governance of data) and ISO 8000 (master data). Approved by the portal owner. Version 2, 2026-12-22. Review yearly.

## Principles

1. **One copy.** Each business fact lives in one real table; other screens filter it. No mirror tables and no views that stand in for a duplicated table (owner rules 2026-12-16 and 2026-12-20).
2. **Clients own their data.** A portal client owns its orders, shipments, partner terms and items. ByKonsol is the processor and keeps them separate (row level security).
3. **Shared reference data is owned by ByKonsol.** Countries, currencies, ports, HS codes, Incoterms and units live in master data (`md` schema) and are the same for every client.
4. **Every change is traceable.** Each table that people or external organizations fill in writes who changed what, and when, to `audit.change_log`; the rights tables write to `public.audit_log`. The tables without a history (logs, counters, copies for speed, outside data, messages) are listed with the reason in `tests/db/process/05_history.sql`, and a new table that is in neither fails the build. Passport numbers, national ids and one-time codes are never copied into the history.
5. **Quality is measured, not assumed.** See [quality.md](quality.md).

## Data areas and owners

| Area                       | Main tables                                                                                                                                          | Business owner                                                        | Steward (day to day)                   |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------- |
| Organizations and partners | `core.organizations`, `core.org_role`, `core.org_identifiers`, `core.org_locations`, `core.organization_partners`, `core.organization_partner_roles` | Portal owner (shared registry); each client for its own partner terms | Portal Admins; client LM               |
| Items and costing          | `goods_services.goods_services` and the `item` schema                                                                                                                    | Each client                                                           | Client LM                              |
| Orders                     | `public.purchase_orders`, `public.sales_orders` and lines                                                                                            | Each client                                                           | Client LM and internal users           |
| Shipments and operations   | `public.shipments`, `public.shipment_steps`, `ops` schema                                                                                            | Each client                                                           | Assigned step owners                   |
| Customs                    | `cst` schema, `goods_services.lot`                                                                                                                             | Each client                                                           | Client customs user / broker           |
| Process templates          | `public.templates`, `public.phases`, `public.steps`                                                                                                  | Portal owner (ByKonsol templates); client for its copies              | Portal Admins                          |
| Master data (reference)    | `md` schema                                                                                                                                          | Portal owner                                                          | Portal Admins                          |
| Users and access           | `public.users`, `public.memberships`, `auth.*`                                                                                                       | Portal owner                                                          | Portal Admins; client LD for own users |
| Audit and logs             | `audit.change_log`, `public.act_as_log`, `public.app_error_log`                                                                                      | Portal owner                                                          | Portal owner                           |
| External data              | `intel` schema                                                                                                                                       | Portal owner                                                          | Portal Admins (API switches)           |

## Classification

| Class        | Meaning                 | Examples                                                               | Rules                                                               |
| ------------ | ----------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Public       | May be published        | Website content, ByKonsol templates, master data lists                 | —                                                                   |
| Internal     | Client business data    | Orders, shipments, items, partner terms                                | Row level security per client; shared only through shipment sharing |
| Confidential | Personal or secret data | Users' national id / passport, e-mail bodies, API keys, mailbox tokens | Owner-only access; never in logs; secrets only on the server        |

## Retention

"In place" rows are enforced by a cron job today (`cron.job`); "Policy" rows are the agreed target with no automatic job yet. The periods for histories and sign-ins are the portal owner's decision of 2026-12-22.

| Data                                                                                                                                        | Kept                                                                               | How removed                                                     | Status   |
| ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------- | -------- |
| Business records (orders, shipments, declarations, items)                                                                                   | While the client account is active, then 5 years (customs record-keeping)          | Export and delete on contract end, owner-approved               | Policy   |
| Who changed what: `audit.change_log`, `public.audit_log`, `public.act_as_log`                                                               | 5 years                                                                            | Nightly job `history-retention`, noted in `audit.retention_log` | In place |
| Sign-ins and assistant questions: `public.user_sessions`, `public.password_change_log`, `public.auth_rate_log`, `public.site_assistant_log` | 12 months                                                                          | The same nightly job                                            | In place |
| `public.app_error_log`                                                                                                                      | 30 days                                                                            | Cron `app-error-log-retention`                                  | In place |
| `public.aim_learn_events`                                                                                                                   | 180 days                                                                           | Cron `learn-events-retention`                                   | In place |
| `public.aim_learn_queue` (processed)                                                                                                        | 7 days                                                                             | Cron `learn-queue-purge`                                        | In place |
| `public.cache_goods_services_blob`                                                                                                                   | 3 days unused                                                                      | Cron `cache-blob-evict`                                         | In place |
| `cron.job_run_details`                                                                                                                      | 1 day                                                                              | Cron `cron-history-purge`                                       | In place |
| External data (`intel` schema)                                                                                                              | Rolling                                                                            | Cron `intel-prune`                                              | In place |
| Backups, encrypted with a passphrase (`ByKonsol_BackUp` repository, releases)                                                               | Made nightly and before every go-live; kept 14 days, first of the month for a year | Workflow `db-backup.yml`                                        | In place |

## Sharing

- With external organizations: only through shipment sharing and partner views, row by row.
- With external services (AI gateway, data APIs, e-mail, WhatsApp): only the fields a feature needs; no bulk exports.
- With authorities: only declaration data the client submits.

## Changes to data structures

A new table, column or function needs: a description (`COMMENT ON`, see [naming.md](naming.md)), an owner area from the table above, row level security, a test build and the owner's "go live".
