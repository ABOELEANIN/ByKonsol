// Makes three documents from the catalogue of a database, so that they say what is there and not what somebody remembers:
//   docs/engineering/DATABASE_SCHEMA.md         the tables of customs, orders and work roles, by subject
//   docs/engineering/DATABASE_RELATIONSHIPS.md  their foreign keys, as diagrams
//   docs/data/dictionary.md                     every table and view with its description (COMMENT ON)
// Usage: PGDATABASE=<database> npm run db:docs. It only reads. A new table that belongs to no subject below stops it.
import { execFileSync } from 'node:child_process'
import { readdirSync, writeFileSync } from 'node:fs'
import prettier from 'prettier'

const SUBJECTS = {
  'Approved orders and shipments':
    'ops.order_source ops.order_revision ops.order_check ops.order_control ops.order_message ops.order_confirmation ops.made_for ops.order_class ops.order_line_use ops.shipment_order ops.shipment_line ops.shipment_line_event ops.return_note ops.line_departure ops.movement_incident ops.service_bill ops.service_bill_event ops.contract ops.contract_price ops.contract_level',
  'Service providers':
    'ops.provider_job ops.provider_job_event ops.provider_vehicle ops.provider_driver ops.provider_trip ops.provider_cost ops.provider_invoice ops.provider_invoice_line ops.provider_payment',
  'Work roles and approvals':
    'ops.work_role ops.work_right ops.work_role_grant ops.approval_setting ops.approval_handover ops.approval_decision ops.approval_notice ops.approval_pass',
  'Compliance tests':
    'ops.compliance_defect ops.compliance_event ops.compliance_result ops.compliance_right ops.compliance_rule ops.compliance_run ops.compliance_test',
  'Customs files':
    'cst.customs_file cst.customs_file_event cst.customs_file_item cst.file_account cst.file_fit cst.file_lot cst.file_move cst.file_route cst.file_step cst.accepted_value cst.shipment_customs cst.shipment_authorization cst.same_goods cst.data_check cst.item_profile cst.hs_accepted cst.valuation',
  'Inspections by authorities':
    'cst.authority_flow cst.authority_status cst.authority_day cst.authority_scope cst.authority_case cst.authority_case_line cst.authority_step cst.authority_exempt cst.authority_unit cst.approval cst.inspection cst.permit cst.permit_authority cst.permit_use',
  'Declarations and places':
    'cst.acid cst.declaration cst.declaration_line cst.declaration_line_invoice cst.declaration_correction cst.declaration_line_before cst.declaration_original cst.declaration_place_change cst.declaration_request cst.declaration_source cst.declaration_source_event cst.declaration_tax cst.place_setting cst.acid_exemption cst.container_early cst.declaration_container cst.declaration_news cst.declaration_taken cst.export_scenario cst.export_system_port',
  'Paid duty, guarantees and claims':
    'cst.claim cst.claim_event cst.claim_file cst.claim_line cst.compliance_setting cst.export_receipt cst.guarantee cst.guarantee_move cst.guarantee_request cst.guarantee_statement cst.quality_rejection cst.refused_goods_rule cst.regime_pair cst.rejection_settlement cst.return_departure cst.return_export cst.support_programme cst.support_rate cst.trademark cst.trademark_rate cst.drawback_entitlement cst.subcontract_move cst.tad_application cst.tad_application_export cst.tad_application_line cst.tad_release_start',
  'Customs finance':
    'cst.tax_figure cst.tax_payment cst.tax_payment_line cst.line_value cst.line_value_part cst.trade_remedy cst.tariff_version cst.hs_decision cst.declaration_version',
  'Compliance and disputes': 'cst.dispute cst.dispute_step cst.finding cst.broker_mandate',
  'Custody and zones':
    'cst.component_certificate cst.component_line cst.component_tax cst.custody_count cst.custody_period cst.valuation_rule cst.zone_approval cst.zone_entry cst.zone_entry_goods cst.zone_fee cst.zone_licence cst.zone_licence_goods cst.zone_move cst.zone_order cst.zone_outside cst.zone_outside_move cst.zone_permit cst.zone_procedure',
  'Economic zones':
    'cst.ez_approval cst.ez_certificate cst.ez_certificate_line cst.ez_certificate_tax cst.ez_count cst.ez_entry cst.ez_entry_goods cst.ez_fee cst.ez_licence cst.ez_licence_goods cst.ez_move cst.ez_order cst.ez_outside cst.ez_outside_move cst.ez_period cst.ez_valuation_rule',
  'Industrial control':
    'cst.bom_use cst.loss_kind cst.loss_treatment cst.making_move cst.making_order cst.norm cst.norm_dispute cst.norm_dispute_event cst.norm_line cst.paper',
  'Industrial development':
    'cst.ida_capacity cst.ida_content cst.ida_content_line cst.ida_event cst.ida_licence cst.ida_line cst.ida_need cst.ida_need_line cst.ida_product cst.ida_product_code cst.ida_take cst.ida_take_move',
  'Regimes, rules and the customs profile of an organization':
    'cst.regime cst.customs_treatment cst.import_purpose cst.trade_programme cst.customs_authorization cst.customs_procedure cst.customs_rule cst.customs_rule_answer cst.customs_rule_approval cst.customs_rule_version',
  'Bonded warehouses and transit':
    'cst.transit cst.transit_step cst.warehouse cst.warehouse_count cst.warehouse_count_line cst.warehouse_stay',
  'Obligations and changes of regime':
    'cst.last_day_notice cst.machine_extension cst.machine_move cst.machine_payment cst.machine_rule cst.machine_stay cst.obligation_move cst.obligation_treatment cst.regime_move',
  'Years, differences and settlements':
    'cst.charge_rule cst.exposure cst.exposure_answer cst.exposure_event cst.fiscal_event cst.fiscal_period cst.fiscal_year cst.netting_rule cst.order_share cst.order_share_line cst.settlement cst.settlement_amount cst.settlement_event cst.settlement_exposure cst.settlement_payment cst.yearly_line cst.yearly_order cst.yearly_report cst.yearly_step cst.year_job cst.year_job_row',
  'Landed cost and the books':
    'cst.books_entry cst.books_file cst.cost_adjustment cst.cost_adjustment_event cst.cost_adjustment_lot cst.cost_adjustment_part cst.cost_job cst.finance_notice cst.fx_entry cst.fx_rate cst.fx_rule',
  'Origin and qualified zones':
    'cst.origin_proof cst.origin_proof_line cst.origin_answer cst.origin_verification cst.qiz_product cst.qiz_address cst.qiz_invoice cst.qiz_check cst.qiz_entry cst.qiz_facility cst.qiz_period cst.qiz_rule',
  'Sources of law and exceptions':
    'cst.evidence_gap cst.reg_check cst.reg_source cst.reg_source_version cst.rule_exception cst.rule_exception_event cst.rule_exception_item',
}
const OWN = "('core', 'goods_services', 'ops', 'cst', 'md', 'intel', 'public', 'audit')"
/** Every table has these links; a diagram with them shows nothing else */
const EVERYWHERE = ['public.tenants', 'public.users', 'core.organizations', 'auth.users']

const ask = sql => {
  const answer = execFileSync(
    'psql',
    ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-c', `select coalesce(json_agg(x), '[]') from (${sql}) x`],
    { encoding: 'utf8', maxBuffer: 1 << 26 },
  )
  return JSON.parse(answer)
}
const objects =
  ask(`select n.nspname as schema, c.relname as name, case c.relkind when 'v' then 'view' else 'table' end as kind,
    coalesce(obj_description(c.oid, 'pg_class'), '') as holds,
    (select count(*) from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped) as columns
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ${OWN} and c.relkind in ('r', 'p', 'v') and not c.relispartition order by 1, 2`)
const links = ask(`select c.conrelid::regclass::text as child, c.confrelid::regclass::text as parent,
    (select string_agg(a.attname, ', ' order by a.attname) from pg_attribute a where a.attrelid = c.conrelid and a.attnum = any(c.conkey)
      and a.attname not in ('tenant_id')) as by
  from pg_constraint c where c.contype = 'f' and c.conparentid = 0 order by 1, 2, 3`)

const last = readdirSync('supabase/migrations').sort().at(-1).replace('.sql', '')
const all = new Map(objects.map(o => [`${o.schema}.${o.name}`, o]))
const placed = Object.values(SUBJECTS).flatMap(s => s.split(' '))
const wrong = [
  ...placed.filter(t => !all.has(t)).map(t => `${t} is not in the database`),
  ...objects
    .filter(o => o.schema === 'cst' && o.kind === 'table' && !placed.includes(`cst.${o.name}`))
    .map(o => `cst.${o.name} belongs to no subject: add it to SUBJECTS`),
]
if (wrong.length) {
  console.error(wrong.join('\n'))
  process.exit(1)
}

const cell = s => String(s).replaceAll('|', '\\|').replaceAll('<', '&lt;').replaceAll('\n', ' ')
const table = (head, rows) =>
  [head, head.map(() => '---'), ...rows].map(r => `| ${r.map(cell).join(' | ')} |`).join('\n')
const said = o => o.holds.replace(/\s*\[[^\]]*\|[^\]]*\]\s*/g, ' ').trim()
const box = t => t.replace('.', '_')
const subjects = Object.entries(SUBJECTS).map(([name, list]) => [name, list.split(' ')])

const schema = `# Tables of customs, orders and work roles

${placed.length} tables, made from the database after migration \`${last}\` by \`npm run db:docs\`. Do not edit by hand. Every column with its type: run
[\`scripts/db-dictionary.sql\`](../../scripts/db-dictionary.sql). Lots, recipes and landed cost runs are in \`goods_services\`, lists in \`md\`.

\`\`\`mermaid
flowchart LR
  MD[md: places, units, currencies, HS codes] --> CST[cst: customs and industry]
  CORE[core: organizations and people] --> CST
  OPS[ops: approved orders, shipments, contracts, work roles] --> CST
  CST --> GS[goods_services: lots, recipes, landed cost]
  CST --> AUDIT[audit: history of every change]
\`\`\`

${subjects
  .map(
    ([name, list]) =>
      `## ${name}\n\n${table(
        ['Table', 'Columns', 'Holds'],
        list.map(t => [`\`${t}\``, all.get(t).columns, said(all.get(t))]),
      )}`,
  )
  .join('\n\n')}

## The same in every table

- \`tenant_id\` with an index, row level security: the organization reads its own rows, and only people whose role and modules allow it.
- Nobody writes directly. Functions in \`public\` check who calls, the module, the state and the amounts, then write.
- \`audit.fn_attach\` keeps every change with who and when. Ledgers and event tables refuse a change or a delete.
- Money and quantities are \`numeric\`, never a floating number. A date is a \`date\`, a moment a \`timestamptz\`.
- An amount that is worked out from rows is not stored beside them, except in what was approved: that keeps the numbers of its day.
`

const drawn = subjects.map(([name, list]) => [
  name,
  links.filter(l => list.includes(l.child) && !EVERYWHERE.includes(l.parent)),
])
const alone = placed.filter(t => !drawn.some(([, ls]) => ls.some(l => l.child === t || l.parent === t)))
const relationships = `# How the tables hang together

Made from the foreign keys of the database after migration \`${last}\` by \`npm run db:docs\`. Do not edit by hand. Links to the organization and to people
are left out: every table has them.

${drawn
  .filter(([, ls]) => ls.length)
  .map(
    ([name, ls]) =>
      `## ${name}\n\n\`\`\`mermaid\nerDiagram\n${ls
        .map(l => `  ${box(l.parent)} ||--o{ ${box(l.child)} : "${l.by}"`)
        .join('\n')}\n\`\`\``,
  )
  .join('\n\n')}

## Links that are not foreign keys

- \`goods_services.lot.declaration_line_id\` leads from a lot to its import line.
- Goods are named by organization and item code, as in the whole app.
- A paper names its record by kind and id (\`cst.claim_file\`, \`cst.paper\`); the function that lists it checks that the record is there.
- An exception names its records the same way (\`cst.rule_exception_item\`).

Tables without a link to another one here, because they are settings, lists or messages: ${alone.map(t => `\`${t}\``).join(', ')}.
`

const schemas = [...new Set(objects.map(o => o.schema))]
const described = objects.filter(o => o.holds).length
const dictionary = `# Data dictionary

ISO/IEC 11179. Made from the descriptions in the database (\`COMMENT ON\`) after migration \`${last}\` by \`npm run db:docs\`. Do not edit by hand: change the
description in a migration and make it again.

- Table level (this page): every table and view in the business schemas. ${described} of ${objects.length} have a description.
- Column level: run [\`scripts/db-dictionary.sql\`](../../scripts/db-dictionary.sql) for every column with its type and description.
- Partitions (for example the monthly parts of \`audit.change_log\`) are left out; they share the description of their parent.

${schemas
  .map(
    s =>
      `## ${s}\n\n${table(
        ['Table', 'Kind', 'Description'],
        objects.filter(o => o.schema === s).map(o => [`\`${s}.${o.name}\``, o.kind, said(o)]),
      )}`,
  )
  .join('\n\n')}
`

for (const [file, md] of [
  ['docs/engineering/DATABASE_SCHEMA.md', schema],
  ['docs/engineering/DATABASE_RELATIONSHIPS.md', relationships],
  ['docs/data/dictionary.md', dictionary],
])
  writeFileSync(file, await prettier.format(md, { ...(await prettier.resolveConfig(file)), filepath: file }))
console.log(`${placed.length} tables by subject, ${links.length} links, ${objects.length} tables and views described.`)
