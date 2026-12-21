# Data governance policy

ISO/IEC 38505-1 (governance of data) and ISO 8000 (master data). Approved by the portal owner. Version 1, 2026-12-21. Review yearly.

## Principles

1. **One copy.** Each business fact lives in one real table; other screens filter it. No mirror tables and no views that stand in for a duplicated table (owner rules 2026-12-16 and 2026-12-20).
2. **Clients own their data.** A portal client owns its orders, shipments, partner terms and items. ByKonsol is the processor and keeps them separate (row level security).
3. **Shared reference data is owned by ByKonsol.** Countries, currencies, ports, HS codes, Incoterms and units live in master data (`md` schema) and are the same for every client.
4. **Every change is traceable.** Business tables are logged in `audit.change_log`.
5. **Quality is measured, not assumed.** See [quality.md](quality.md).

## Data areas and owners

| Area                       | Main tables                                                                                                                                | Business owner                                                        | Steward (day to day)                   |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- | -------------------------------------- |
| Organizations and partners | `core.organizations`, `core.org_role`, `core.org_identifiers`, `core.org_locations`, `core.company_partners`, `core.company_partner_roles` | Portal owner (shared registry); each client for its own partner terms | Portal Admins; client LM               |
| Items and costing          | `item.item` and the `item` schema                                                                                                          | Each client                                                           | Client LM                              |
| Orders                     | `public.purchase_orders`, `public.sales_orders` and lines                                                                                  | Each client                                                           | Client LM and internal users           |
| Shipments and operations   | `public.shipments`, `public.shipment_steps`, `ops` schema                                                                                  | Each client                                                           | Assigned step owners                   |
| Customs                    | `cst` schema, `item.lot`                                                                                                                   | Each client                                                           | Client customs user / broker           |
| Process templates          | `public.templates`, `public.phases`, `public.steps`                                                                                        | Portal owner (ByKonsol templates); client for its copies              | Portal Admins                          |
| Master data (reference)    | `md` schema                                                                                                                                | Portal owner                                                          | Portal Admins                          |
| Users and access           | `public.users`, `public.memberships`, `auth.*`                                                                                             | Portal owner                                                          | Portal Admins; client LD for own users |
| Audit and logs             | `audit.change_log`, `public.act_as_log`, `public.app_error_log`                                                                            | Portal owner                                                          | Portal owner                           |
| External data              | `intel` schema                                                                                                                             | Portal owner                                                          | Portal Admins (API switches)           |

## Classification

| Class        | Meaning                 | Examples                                                               | Rules                                                               |
| ------------ | ----------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Public       | May be published        | Website content, ByKonsol templates, master data lists                 | —                                                                   |
| Internal     | Client business data    | Orders, shipments, items, partner terms                                | Row level security per client; shared only through shipment sharing |
| Confidential | Personal or secret data | Users' national id / passport, e-mail bodies, API keys, mailbox tokens | Owner-only access; never in logs; secrets only on the server        |

## Retention

"In place" rows are enforced by a cron job today (`cron.job`); "Policy" rows are the agreed target with no automatic job yet.

| Data                                                      | Kept                                                                      | How removed                                                                                                                  | Status   |
| --------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------- |
| Business records (orders, shipments, declarations, items) | While the client account is active, then 5 years (customs record-keeping) | Export and delete on contract end, owner-approved                                                                            | Policy   |
| `audit.change_log`                                        | 5 years                                                                   | Monthly partitions (`audit-partitions` cron creates them); dropping old ones only by the owner, since the log is append-only | Policy   |
| `public.app_error_log`                                    | 30 days                                                                   | Cron `app-error-log-retention`                                                                                               | In place |
| `public.aim_learn_events`                                 | 180 days                                                                  | Cron `learn-events-retention`                                                                                                | In place |
| `public.aim_learn_queue` (processed)                      | 7 days                                                                    | Cron `learn-queue-purge`                                                                                                     | In place |
| `public.cache_items_blob`                                 | 3 days unused                                                             | Cron `cache-blob-evict`                                                                                                      | In place |
| `cron.job_run_details`                                    | 1 day                                                                     | Cron `cron-history-purge`                                                                                                    | In place |
| External data (`intel` schema)                            | Rolling                                                                   | Cron `intel-prune`                                                                                                           | In place |
| Sessions, act-as sessions                                 | 90 days                                                                   | —                                                                                                                            | Policy   |
| Backups (`bykonsol-db-backup` repository)                 | Nightly and before every go-live                                          | Workflow retention                                                                                                           | In place |

## Sharing

- With partners: only through shipment sharing and partner views, row by row.
- With external services (AI gateway, data APIs, e-mail, WhatsApp): only the fields a feature needs; no bulk exports.
- With authorities: only declaration data the client submits.

## Changes to data structures

A new table, column or function needs: a description (`COMMENT ON`, see [naming.md](naming.md)), an owner area from the table above, row level security, a test build and the owner's "go live".
