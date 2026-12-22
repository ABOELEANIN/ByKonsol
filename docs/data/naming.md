# Database naming and structure rule

ISO/IEC 9075 good practice and ISO/IEC 11179 naming. Applies to every **new** database object from 2026-12-21. Existing names stay until a table is touched for another reason.

| Object             | Rule                                                                                                                                                                                   | Example                                |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Schema             | One per business area: `core` organizations, `item` items, `ops` shipment operations, `cst` customs, `md` master data, `intel` external data, `audit` history, `public` app and legacy | `cst.declaration`                      |
| Table              | Singular noun, snake_case, no prefix                                                                                                                                                   | `ops.leg`, not `ops.legs` or `tbl_leg` |
| Primary key        | `id` (uuid or bigint)                                                                                                                                                                  | `id uuid default gen_random_uuid()`    |
| Foreign key column | `<table>_id`, or `<role>_org_uid` for organizations                                                                                                                                    | `shipment_id`, `buyer_org_uid`         |
| Tenant column      | `tenant_id` on every client-owned table, with row level security on it                                                                                                                 | —                                      |
| Time columns       | `created_at`, `updated_at` as `timestamptz` (UTC)                                                                                                                                      | —                                      |
| Codes              | Standard code lists only: ISO 3166-1 alpha-2 country, ISO 4217 currency, UN/LOCODE place, HS code, Incoterms 2020                                                                      | `country_code char(2)`                 |
| Flags              | `is_<adjective>` boolean                                                                                                                                                               | `is_active`                            |
| Function           | `fn_<verb>_<object>`; `SECURITY DEFINER` only with an identity check and `set search_path`                                                                                             | `fn_get_report`                        |
| View               | `v_<name>`, `security_invoker = true`; for reading only, never as a copy of another table                                                                                              | `v_declaration_list`                   |
| Constraint / index | `<table>_<cols>_fk`, `_uq`, `_ck`; `ix_<table>_<cols>`                                                                                                                                 | `ix_leg_shipment_id`                   |

Every new table and column gets a `COMMENT ON` description in the same migration. Every link between tables is a real foreign key unless the row must outlive its parent (logs, history), in which case the comment says so.

## Foreign key review, 21 Dec 2026

54 `public` tables had no foreign key. Each `*_id` / `*_uid` column in them was checked for orphan rows:

| Column                                                                                                                        | Parent                      |    Orphans | Decision                                                                                 |
| ----------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ---------: | ---------------------------------------------------------------------------------------- |
| `public.user_sessions.user_id`                                                                                                | `public.users`              |          0 | Foreign key, delete cascade (`dbstd21_04_foreign_keys`)                                  |
| `public.workflow_changes.user_id`                                                                                             | `public.users`              |          0 | Foreign key, set null (history keeps the change)                                         |
| `public.aim_activity.run_id`                                                                                                  | `public.aim_runs`           |          0 | Foreign key, set null                                                                    |
| `public.company_module_settings.company_id`                                                                                   | `public.tenants`            |          0 | Foreign key, delete cascade                                                              |
| `public.workflow_changes.template_id`                                                                                         | `public.templates`          | 434 of 568 | No key: history of deleted templates is kept on purpose                                  |
| `public.aim_legal_*.inst_id`, `public.aim_knowledge.inst_id`                                                                  | `public.aim_legal_registry` |       0–10 | No key yet: `inst_id` is not unique in the registry (merged duplicates use pointer rows) |
| `public.rpt_organization_counts.tenant_id`                                                                                    | —                           |     5 of 8 | No key: report rows keyed by company, rebuilt hourly                                     |
| `public.act_as_log`, `public.audit_log`, `public.aim_learn_*`, `public.user_sessions.session_id`, `public.site_assistant_log` | —                           |          — | Logs and queues: rows must outlive their parent, no key                                  |
| `public.contact_points.owner_id`                                                                                              | several                     |          — | Points at people or sites (more than one parent table), no key                           |
