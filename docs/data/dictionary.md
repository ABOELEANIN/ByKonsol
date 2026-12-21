# Data dictionary

ISO/IEC 11179. Generated on 21 Dec 2026 from the live database descriptions (`COMMENT ON`, migration `dbstd21_01_data_dictionary`). Do not edit by hand: change the description in a migration and regenerate.

- Table level (this page): every table and view in the business schemas, with its description. 349 of 350 objects are described; `public.app_error_log` (error log written by `src/instrumentation.ts`) still needs a comment.
- Column level: run [`scripts/db-dictionary.sql`](../../scripts/db-dictionary.sql) for every column with its type and description (782 columns described on 21 Dec 2026).
- Partitions (for example the monthly parts of `audit.change_log`) are left out; they share their parent's description.

## audit

| Table | Kind | Description |
| --- | --- | --- |
| `audit.change_log` | table | Append-only change history (who, when, which row, old and new values, acting-as), partitioned by month. |

## core

| Table | Kind | Description |
| --- | --- | --- |
| `core.company_partner_roles` | table | Commercial terms per client, partner and role (currency, payment terms, credit limit, Incoterm, validity). |
| `core.company_partners` | table | A portal client's own partner record for an organization: internal code, display name, approval status. |
| `core.org_identifiers` | table | Official identifiers of an organization (tax id, commercial register, EORI, SWIFT...), one row per scheme and value. |
| `core.org_locations` | table | Sites and addresses of an organization (HQ, branches, warehouses, customs sites). |
| `core.org_role` | table | Roles an organization plays (client, vendor, customer, LSP, bank, authority...); one row per organization and role. |
| `core.org_role_type` | table | Reference list of organization role codes with labels, group and allowed modules. |
| `core.org_tenant_link` | table | Which portal client (tenant) can see which organization. |
| `core.organizations` | table | Every organization in one table (ByKonsol, portal clients, partners, banks, government, NGOs); told apart by core.org_role. |
| `core.partner_code_link` | table | Maps a client's internal partner code to the organization (org_uid). |
| `core.sync_issue` | table | Problems met while syncing partner data between master data and core tables, until resolved. |
| `core.tax_id_formats` | table | Tax id pattern and display mask per country, used to validate tax ids. |
| `core.v_partner_company` | view | Read view: each client's partners with code, type, name, country and status. |

## cst

| Table | Kind | Description |
| --- | --- | --- |
| `cst.acid` | table | Egyptian ACID (Advance Cargo Information) numbers requested for import shipments. |
| `cst.declaration` | table | Customs declarations per shipment: country, direction, regime, office, broker, channel and status dates. |
| `cst.declaration_line` | table | Lines of a customs declaration: item, HS code, origin, quantity, weights, value and preference. |
| `cst.declaration_line_invoice` | table | Links declaration lines to commercial invoice lines with the quantity and value taken. |
| `cst.declaration_tax` | table | Duties and taxes per declaration line (type, base, rate, amount). |
| `cst.v_declaration_list` | view | Read view: declarations with shipment, ACID, line count, value, duty and tax totals. |

## intel

| Table | Kind | Description |
| --- | --- | --- |
| `intel.airports` | table | Airports reference (IATA/ICAO codes, name, type, position, country). |
| `intel.api_credentials` | table | Where a secret lives (env var name or Vault id). Never the secret itself. |
| `intel.api_endpoints` | table | Endpoints of each external data provider, with method, parameters and samples. |
| `intel.api_providers` | table | External aviation/maritime/data API providers: access terms, licence, limits, health and on/off switch. |
| `intel.api_settings` | table | Master on/off switch for all external API integrations. |
| `intel.api_sync_jobs` | table | Scheduled sync jobs per provider endpoint, with status and counts. |
| `intel.api_usage_daily` | table | Daily call, error and quota totals per provider. |
| `intel.api_usage_logs` | table | One row per external API call (status, time, quota left, error). |
| `intel.aviation_data` | table | Latest known flight records (schedule, status, position) from external providers. |
| `intel.aviation_weather` | table | Airport weather reports (METAR/TAF). |
| `intel.maritime_data` | table | Latest known vessel records (identity, voyage, position, status) from external providers. |
| `intel.track_points` | table | Position history points for tracked flights and vessels. |
| `intel.watchlist` | table | Flights, vessels or containers a client tracks for a shipment. |

## item

| Table | Kind | Description |
| --- | --- | --- |
| `item.charge_type` | table | Landed cost charge types (freight, insurance, duty, clearance...). |
| `item.company_duty_override` | table | Company-specific duty rates that override the general tariff. |
| `item.company_settings` | table | Item master settings per company. |
| `item.conversion_cost` | table | Conversion (manufacturing) cost per item and period. |
| `item.cost_run` | table | Cost calculation runs. |
| `item.custody_balance` | view | Material custody per imported lot: received minus consumed, export write-offs and releases, with the custody deadline. |
| `item.custody_release` | table | Custody of an imported lot ended without an export (duty paid, destroyed, re-exported as is). Append-only; a mistake is cancelled by one REVERSAL row. |
| `item.duty_rate` | table | Duty rates per HS code, country and scheme. |
| `item.entitlement_claim` | table | Claims made under an entitlement scheme. |
| `item.entitlement_claim_line` | table | Lines of an entitlement claim. |
| `item.entitlement_scheme` | table | Duty drawback and entitlement schemes. |
| `item.export_consumption` | table | One frozen record per exported quantity: which recipe version and customs norm were used. Written once; a mistake is cancelled by a REVERSAL row. |
| `item.export_consumption_alloc` | table | Which input lots a consumption line used (FIFO or picked by hand). qty is negative on REVERSAL rows. |
| `item.export_consumption_line` | table | Imported material consumed by an export (BOM write-off). |
| `item.fx_rate` | view | Read view: exchange rates from master data. |
| `item.hs_code` | view | HS codes: read-only view over Master Data list md.hsc. Edit HS codes in Master Data. |
| `item.item` | table | Item master: one row per item per company (code, names, type, HS code, UoM, status, attributes). |
| `item.item_category` | table | Item category tree per company. |
| `item.item_customer` | table | Customer-specific item data (customer item code, description). |
| `item.item_file` | table | Files attached to an item (pictures, data sheets). |
| `item.item_i18n_job` | table | Queue of item names waiting for machine translation into the 12 languages. |
| `item.item_manfacture` | table | Manufacturing data per item (make/buy, yield, routing). |
| `item.item_pack` | table | Packaging levels of an item (pack sizes, weights, dimensions). |
| `item.item_service` | table | Service item details (billing basis, unit, duration). |
| `item.item_site` | table | Item settings per site or warehouse. |
| `item.item_status_history` | table | History of item status changes. |
| `item.item_substitute` | table | Substitute items allowed for an item. |
| `item.item_supplier` | table | Supplier-specific item data (supplier item code, lead time, minimum order). |
| `item.item_trade` | table | Trade data per item (HS code by country, origin, preference, licences). |
| `item.item_type` | table | Item types (raw, semi-finished, finished, service...) and their rules. |
| `item.item_uom_conversion` | table | Unit of measure conversions per item. |
| `item.landed_allocation` | table | How landed charges are spread over items. |
| `item.landed_charge` | table | Charges included in a landed cost run. |
| `item.landed_run` | table | Landed cost calculation runs. |
| `item.lot` | table | Lots (batches) of imported or produced goods, with origin and custody. |
| `item.lot_consumption` | table | Quantities taken from a lot. |
| `item.lot_origin_history` | table | Origin changes of a lot. |
| `item.lot_period_extension` | table | Extensions of a lot's custody period (temporary admission). |
| `item.origin_determination` | table | Origin worked out per item and scheme. |
| `item.origin_group_country` | table | Countries in each origin group (cumulation). |
| `item.origin_rule` | table | Rules of origin per scheme and HS code. |
| `item.origin_scheme` | table | Rules of origin schemes (trade agreements). |
| `item.price_list` | table | Price lists. |
| `item.purchase_price` | table | Purchase prices per item, supplier and period. |
| `item.recipe` | table | Bills of material (recipes) for semi-finished and finished items. |
| `item.recipe_approval` | table | An authority's approval of a recipe version as the consumption norm for a scheme (TA, drawback, QIZ, origin, subsidy). |
| `item.recipe_line` | table | Components of a recipe with quantity and loss. |
| `item.recipe_line_formula` | table | Safe formula giving a recipe line's net quantity per base quantity. |
| `item.recipe_line_loss` | table | Loss classes of one recipe line; they add up into recipe_line.loss_pct. |
| `item.recipe_line_matrix` | table | N-axis lookup for a recipe line (for example size and width) giving quantity and/or the component to use. |
| `item.recipe_line_rule` | table | IF condition THEN effect rules for one recipe line, run by priority. |
| `item.recipe_line_variant_qty` | table | Component quantity per size or colour variant. |
| `item.routing` | table | Production routings. |
| `item.routing_step` | table | Operations of a routing. |
| `item.sales_price` | table | Sales prices per item, customer or price list and period. |
| `item.scheme_loss_treatment` | table | Company-confirmed treatment of each loss class per scheme (write off, duty payable, deduct, ignore). |
| `item.serial` | table | Serial numbers of serialized items. |
| `item.site` | table | Sites and warehouses used by item and stock data. |
| `item.size_pack` | table | Size packs (prepacks) for garments. |
| `item.size_pack_line` | table | Sizes and quantities in a size pack. |
| `item.standard_cost` | table | Standard cost per item and period. |
| `item.stock_balance` | view | Read view: stock on hand per item, site and lot. |
| `item.stock_move` | table | Stock movements (in, out, transfer, adjustment). |
| `item.uom` | view | Read view: units of measure from master data. |
| `item.variant_axis` | table | Variant axes (size, colour...). |
| `item.variant_scale` | table | Size or colour scales. |
| `item.variant_scale_value` | table | Values in a variant scale. |

## md

Master Data lists. Each `md.<code>` table holds one list; the list code is in capitals.

| Table | Kind | Description |
| --- | --- | --- |
| `md.acc` | table | ACCOUNTS (ACC) |
| `md.bmk` | table | BENCHMARKS (BMK) |
| `md.bty` | table | BRANCH TYPE (BTY) |
| `md.cnt` | table | COUNTRY (CNT) |
| `md.cnv` | table | CONVERSION (CNV) |
| `md.coo` | table | CERTIFICATE OF ORIGIN (COO) |
| `md.cur` | table | CURRENCY (CUR) |
| `md.cxd` | table | CARGOX DOCUMENT TYPE (CXD) |
| `md.doc` | table | DOCUMENT TYPE (DOC) |
| `md.dtc` | table | DUTY CATEGORY (DTC) |
| `md.dty` | table | DUTY (DTY) |
| `md.equ` | table | EQUIPMENT (EQU) |
| `md.flw` | table | FLOW (FLW) |
| `md.fxe` | table | EXCHANGE RATE (FXE) |
| `md.hsc` | table | HS CODE (HSC) |
| `md.icr` | table | INCOTERM COST RULES (ICR) |
| `md.inc` | table | INCOTERM (INC) |
| `md.irl` | table | ITEM CLASSIFICATION RULES (IRL) |
| `md.loc` | table | LOCATIONS (LOC) |
| `md.lty` | table | LOCATION TYPES (LTY) |
| `md.mc1` | table | MATERIAL DIVISION (MC1) |
| `md.mc2` | table | MATERIAL SUB DIVISION (MC2) |
| `md.mc3` | table | MATERIAL CATEGORY (MC3) |
| `md.mc4` | table | MATERIAL SUB CATEGORY (MC4) |
| `md.mot` | table | MODE OF TRANSPORT (MOT) |
| `md.pay` | table | PAYMENT TERM (PAY) |
| `md.pct` | table | PARTNER CATEGORY (PCT) |
| `md.pdp` | table | PARTNER DEPARTMENTS (PDP) |
| `md.pdt` | table | DEPARTMENT TYPE (PDT) |
| `md.prc` | table | PARTNER COUNTRIES (PRC) |
| `md.prf` | table | PAYMENT REFERENCE (PRF) |
| `md.pty` | table | PARTNER TYPE (PTY) |
| `md.pym` | table | PAYMENT MODE (PYM) |
| `md.rtl` | table | SERVICE RATE LINES (RTL) |
| `md.set` | table | SETTINGS (SET) |
| `md.sgl` | table | SERVICE GENERAL LEDGER (SGL) |
| `md.src` | table | SERVICE (SRC) |
| `md.sty` | table | SITE TYPE (STY) |
| `md.sub` | table | Country subdivisions (governorates, states, provinces). |
| `md.svc` | table | SERVICE CODE (SVC) |
| `md.tag` | table | COLOR (TAG) |
| `md.tax_code` | table | Tax codes used on items and invoices (e-invoice and VAT codes). |
| `md.und` | table | UN DOCUMENT CODE (UND) |
| `md.unl` | table | UN/LOCODE (UNL) |
| `md.uom` | table | UNIT OF MEASURE (UOM) |

## ops

| Table | Kind | Description |
| --- | --- | --- |
| `ops.charge` | table | Charges on a shipment or leg (code, payee, amount, currency, invoice reference). |
| `ops.commercial_invoice` | table | Commercial invoices (seller, buyer, currency, Incoterm, linked PO/SO and shipment). |
| `ops.commercial_invoice_line` | table | Lines of a commercial invoice: item, HS code, origin, quantity, price, value and weights. |
| `ops.consignment_unit` | table | Containers, trailers and other units of a shipment (number, size type, seal, weights, VGM). |
| `ops.field_alias` | table | Other names for standard shipment fields, used to map form answers into ops tables. |
| `ops.field_dictionary` | table | Standard shipment fields and the ops table/column each one is saved to. |
| `ops.leg` | table | Transport legs of a shipment: mode, carrier, vessel or flight, voyage, from/to and dates. |
| `ops.milestone` | table | Planned and actual milestone events of a shipment (event code, time, place, source). |
| `ops.shipment_cargo` | table | Cargo totals of a shipment (weights, volume, packages, free days). |
| `ops.shipment_line` | table | Goods lines of a shipment, linked to PO/SO lines and to a consignment unit. |
| `ops.shipment_reference` | table | Reference numbers of a shipment (B/L, AWB, booking, customer reference...). |
| `ops.v_invoice_line_pick` | view | Read view: invoice lines with the quantity already declared, for picking into declarations. |

## public

Groups of similar tables are shown once with a `*` pattern.

| Table | Kind | Description |
| --- | --- | --- |
| `public.act_as_internal_sessions` | table | Sessions where an admin acts as an internal user. |
| `public.act_as_log` | table | Log of every act-as start and stop. |
| `public.act_as_manager_sessions` | table | Sessions where an admin acts as a client's Logistics Manager. |
| `public.act_as_sessions` | table | Sessions where a user acts on behalf of a partner. |
| `public.agent_email_outbox` | table | E-mails waiting to be sent by the assistant. |
| `public.agent_email_threads` | table | E-mail threads the assistant takes part in. |
| `public.aim_*` (activity, company_benchmarks, email_intel, inbox, knowledge, learn_events, learn_queue, partner_profiles, platform_benchmarks, queries, questions, runs, seen, snapshots, sources) | table | AI assistant (AIM) data. |
| `public.aim_legal_*` (changes, deadlines, gaps, glossary, note_revisions, notes, registry, signals, topics, update_flags, updates; instruments is a view) | table | Legal registry (laws, decrees, circulars) data. |
| `public.aim_state` | table | AI Logistics Manager: one state row for the whole engine (learning + legal and regulatory). |
| `public.app_change_notes` | table | Plain-English change notes, one per app change; feed the in-app documentation. |
| `public.app_doc_i18n_job` | table | Queue of documentation sections waiting for translation. |
| `public.app_doc_section_history` | table | Earlier versions of documentation sections. |
| `public.app_doc_section_i18n` | table | Translated documentation sections. |
| `public.app_doc_sections` | table | DOCUMENTATION library sections, with who may see each one (clients, users, admins). |
| `public.app_doc_watch_job` | table | Jobs that update documentation from change notes. |
| `public.app_doc_watch_state` | table | Last processed point of the documentation watcher. |
| `public.app_docs` | table | DOCUMENTATION library: one row per ByKonsol document. |
| `public.app_error_log` | table | (no description yet) Server errors logged by the app, kept 30 days. |
| `public.audit_log` | table | Older audit trail (kept; new history goes to audit.change_log). |
| `public.bl_checks` | table | Bill of lading checks run on a shipment. |
| `public.cache_items_blob` | table | Packed item list sent to browsers for offline use. |
| `public.cache_mdx_blob` | table | Packed master data lists sent to browsers. |
| `public.cache_partner_blob` | table | Packed partner list sent to browsers. |
| `public.cache_versions` | table | Version stamp per browser cache, so browsers know when to reload. |
| `public.cities` | table | Cities reference. |
| `public.company_columns` | table | Custom columns a company adds to its items, orders, partners or locations. |
| `public.company_connections` | table | Links between two portal companies. |
| `public.company_doc_settings` | table | Document header, footer, stamp and watermark settings per company. |
| `public.company_document_types` | table | Document types a company uses. |
| `public.company_mailboxes` | table | Company e-mail mailboxes connected to the portal. |
| `public.company_module_settings` | table | Modules switched on per company. |
| `public.company_order_settings` | table | Purchase/sales order entry settings per company. |
| `public.company_party_departments` | table | Departments of a party inside a company. |
| `public.company_upgrade_requests` | table | Requests from companies to upgrade their plan. |
| `public.contact_points` | table | Contact points (phone, e-mail) of people and sites. |
| `public.countries`, `public.currencies`, `public.incoterms`, `public.payment_terms`, `public.ports` | view | Read views over Master Data lists. |
| `public.data_quality_score` | table | Nightly data quality measurements (ISO/IEC 25012): rows checked and rows passing per rule, per day, platform-wide or per client company. |
| `public.departments` | table | Departments of a company. |
| `public.director_companies` | table | Client companies each Logistics Director manages. |
| `public.document_types` | table | Reference list of document types. |
| `public.documents` | table | Documents uploaded to shipments and steps. |
| `public.effective_access` | table | Resolved access rights per user. |
| `public.email_folders`, `public.email_messages`, `public.email_threads` | table | Folders, messages and conversations of connected mailboxes. |
| `public.form_counters` | table | Running numbers for forms. |
| `public.form_records` | table | Answers saved from step forms. |
| `public.functions` | table | Job functions a company uses. |
| `public.grant_scopes` | table | Scopes a role grant can cover. |
| `public.item_xref`, `public.items` | table | Old item list and cross-reference used by order links (item master is item.item). |
| `public.job_state` | table | Last run state of background jobs. |
| `public.languages` | table | Languages the app supports. |
| `public.lex_*`, `public.learning_*`, `public.legal_update*`, `public.email_intelligence`, `public.company_process_benchmarks`, `public.company_stakeholder_profiles`, `public.platform_benchmarks` | view | Old names kept as aliases. The data lives in the aim_* tables. |
| `public.map_places` | table | Places shown on My MAP. |
| `public.map_shipments` | table | My MAP: one row per shipment shown on the company map. |
| `public.map_sim_carriers` | table | Sample carriers for the My MAP simulator. |
| `public.mdx_rows` | view | Read view: rows of master data tables for the master data editor. |
| `public.mdx_tables` | table | Master data tables the editor shows, with rights. |
| `public.memberships` | table | Which users belong to which companies. |
| `public.modules` | table | Product modules (FIN, FOU, LIN, LOU, CDZ...). |
| `public.name_translations` | table | Translations of user-created names; key = English name. |
| `public.nav_menu_nodes` | table | Side menu layout set by the Portal Super Admin for every user. |
| `public.nav_start_pages` | table | Start page after sign-in per role. |
| `public.order_import_profiles` | table | Saved Excel column mappings for order imports. |
| `public.order_links` | table | Links between purchase and sales order lines. |
| `public.org_identifiers`, `public.sites` | view | Read views over core.org_identifiers and core.org_locations. |
| `public.org_units` | table | Organisation units of a company. |
| `public.partner_contacts` | table | Contact people at partners. |
| `public.partner_relationships`, `public.relationship_roles`, `public.role_types`, `public.tenant_stakeholders` | view | Read views over partner relationships, role types and stakeholders. |
| `public.partner_review_queue` | table | Partner records waiting for review (possible duplicates, missing data). |
| `public.password_change_log` | table | Log of password changes. |
| `public.permissions` | table | Permission codes. |
| `public.phases` | table | Phases of a process template. |
| `public.portal_invites` | table | Invitations to join the portal. |
| `public.portal_roles` | table | Portal roles (Super Admin, Portal Admin, client roles). |
| `public.purchase_orders`, `public.purchase_order_lines` | table | Purchase orders and their lines. |
| `public.quotations` | table | Freight quotations. |
| `public.rate_comparisons` | table | Rate comparisons between quotations. |
| `public.role_grants`, `public.role_permissions`, `public.role_terms` | table | Rights, permissions and default commercial terms per role. |
| `public.rpt_company_counts` | table | Report totals per client company, refreshed hourly. |
| `public.sales_orders`, `public.sales_order_lines` | table | Sales orders and their lines. |
| `public.session_limits` | table | Session limits per role or company. |
| `public.shipment_email_links` | table | E-mails linked to shipments. |
| `public.shipment_flow` | table | Process flow copied onto a shipment. |
| `public.shipment_parties` | table | Parties on a shipment (shipper, consignee, LSP...). |
| `public.shipment_step_data` | table | Data entered on shipment steps. |
| `public.shipment_steps` | table | Steps of a shipment with status, assignee and dates. |
| `public.shipments` | table | Shipments. |
| `public.site_assistant_log` | table | Questions asked to the public website assistant. |
| `public.site_content`, `public.site_content_history` | table | Public website content and its earlier versions. |
| `public.step_assignments`, `public.step_dependencies`, `public.step_form_fields`, `public.step_receivers`, `public.steps` | table | Steps of a process template: who does them, order, form fields and receivers. |
| `public.system_tools`, `public.tool_runs` | table | Super Admin maintenance tools and their runs. |
| `public.templates` | table | Process templates (flows). |
| `public.tenant_connections`, `public.tenant_entities`, `public.tenants` | table | Portal clients (tenants), their legal entities and connections. |
| `public.ui_table_layout_defaults`, `public.ui_table_layouts` | table | Default and saved table layouts and appearance per user. |
| `public.unit_types` | table | Consignment unit types. |
| `public.user_departments` | table | Which users belong to which departments. |
| `public.user_mailboxes` | table | User e-mail mailboxes. |
| `public.user_sessions` | table | Signed-in sessions. |
| `public.user_whatsapp`, `public.wa_link_codes`, `public.wa_messages` | table | WhatsApp numbers linked to users, link codes and messages. |
| `public.users` | table | Portal users and their profile. |
| `public.v_shipments` | view | Read view: shipments list. |
| `public.workflow_*` (ai_memory, annotations, changes, edges, events, knowledge, nodes, notifications, publishes, run_edges, schedules, settings, snapshots) | table | Process builder data. |
