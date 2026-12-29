import { isAppTable, type LookupCfg } from './lookupCfg'

/** Plain names for the columns of the app's tables, as the form builder shows them. Master Data lists keep their own column codes. */

// kept by the app for itself: of no use in a form, so the builder does not offer them
const OWN =
  /^(actual_)?(tenant_id|record_key|line_key|svc_.*|legacy_.*|flow_.*|trigger_.*|settings_group|sort|sort_order|display_order|level_order|seq|id_value_norm|bl_file_path|parent_node|scheme_codes|test_opts|is_test|is_protected|source_(record|provider|template)_id|connection_id|carrier_key|my_(kind|order|tenant)|other_(kind|order|tenant)|dependency_mode|pattern|portal_(only|user)|rule_set|display_mask|must_change_password|instruction_step_id|created_by_(company|manager)_id|entry_source|prt_code|pdp_code|key|at|top_mgmt)$/

const LANGUAGES: Record<string, string> = {
  ...{ ar: 'Arabic', de: 'German', en: 'English', es: 'Spanish', fr: 'French', hi: 'Hindi' },
  ...{ ja: 'Japanese', ko: 'Korean', pt: 'Portuguese', ru: 'Russian', tr: 'Turkish', zh: 'Chinese' },
}

// short forms inside a name, spelled out
const WORDS: Record<string, string> = {
  ...{
    no: 'number',
    qty: 'quantity',
    pct: 'percent',
    doc: 'document',
    loc: 'location',
    org: 'organization',
    fx: 'exchange',
    alt: 'alternative',
  },
  ...{
    ref: 'reference',
    uom: 'unit of measure',
    partner: 'external organization',
    stakeholder: 'external organization',
  },
  ...{
    counterparty: 'other party',
    lsp: 'LSP',
    hs: 'HS',
    bl: 'B/L',
    po: 'purchase order',
    so: 'sales order',
    acid: 'ACID',
  },
  ...{
    iata: 'IATA',
    icao: 'ICAO',
    sla: 'SLA',
    vgm: 'VGM',
    cargox: 'CargoX',
    company: 'organization',
    recipe: 'bill of material',
    min: 'minimum',
    max: 'maximum',
  },
  ...{ dest: 'destination', einvoice: 'e-invoice', cogs: 'cost of goods sold', tenant: 'portal customer' },
  ...{
    kg: '(kg)',
    m: '(m)',
    m3: '(m³)',
    cbm: '(m³)',
    deg: '(degrees)',
    days: '(days)',
    months: '(months)',
    minutes: '(minutes)',
    hours: '(hours)',
    kmh: '(km/h)',
    knots: '(knots)',
    kt: '(knots)',
    c: '(°C)',
  },
}

// names that the words alone would not make clear
const NAMES: Record<string, string> = {
  ...{ id: 'Record number', uom: 'Unit of measure', qty: 'Quantity', pct: 'Percent', cbm: 'Volume (m³)' },
  ...{
    eta: 'Estimated arrival',
    etd: 'Estimated departure',
    ata: 'Actual arrival',
    atd: 'Actual departure',
    lat: 'Latitude',
    lon: 'Longitude',
  },
  ...{
    imo: 'IMO number',
    mmsi: 'MMSI number',
    acid: 'ACID number',
    ucr: 'UCRD number',
    acid_no: 'ACID number',
    ucr_no: 'UCRD number',
    un_number: 'UN number',
  },
  ...{
    organization_uid: 'Organization',
    org_uid: 'Organization',
    is_active: 'Active',
    is_hq: 'Headquarters',
    active: 'Active',
    as_of: 'As of',
  },
  ...{
    gross_kg: 'Gross weight (kg)',
    net_kg: 'Net weight (kg)',
    tare_kg: 'Tare weight (kg)',
    vgm_kg: 'Verified gross mass (kg)',
  },
  ...{ qty_kg: 'Quantity (kg)', temp_c: 'Temperature (°C)' },
  ...{
    hs_code: 'HS code',
    hs_prefix: 'HS code begins with',
    bl_awb: 'B/L or AWB number',
    bl_originals: 'Number of original B/Ls',
  },
  ...{
    color_hex: 'Color code',
    dg_class: 'Dangerous goods class',
    ident: 'Identifier',
    fx_rate: 'Exchange rate',
    fx_date: 'Exchange rate date',
  },
  ...{ ex_works: 'Ex works price', factor_to_base: 'Factor to base unit', on_ground: 'On the ground' },
  ...{
    lsp_role: 'LSP category',
    recipe_line_no: 'Bill of material line number',
    is_sellable: 'Can be sold',
    is_purchasable: 'Can be purchased',
  },
  ...{
    is_manufacturable: 'Can be manufactured',
    is_stocked: 'Kept in stock',
    is_purchase: 'Purchase',
    carrier_ident: 'Carrier identifier',
  },
  ...{
    size_bytes: 'File size (bytes)',
    mime_type: 'File type',
    raw_text: 'Original text',
    max_stack: 'Highest stack',
    callsign: 'Call sign',
  },
  ...{
    qty_in_base: 'Quantity in base unit',
    required_regime: 'Required customs regime',
    regime: 'Customs regime',
    decl_type: 'Declaration type',
  },
  ...{
    volumetric_kg_per_m3: 'Volumetric weight (kg per m³)',
    acted_on_behalf_of: 'Acted on behalf of',
    aircraft_icao24: 'Aircraft ICAO address',
  },
  ...{
    volume_diff_cbm: 'Volume difference (m³)',
    weight_diff_kg: 'Weight difference (kg)',
    wind_dir_deg: 'Wind direction (degrees)',
  },
  ...{
    id_scheme: 'Identifier type',
    id_value: 'Identifier',
    national_id: 'National ID number',
    tax_id: 'Tax ID',
    tax_id_verified: 'Tax ID verified',
  },
  ...{
    importer_tax_id: 'Importer tax ID',
    exporter_cargox_id: 'Exporter CargoX ID',
    item_organization_uid: 'Organization of the item',
    months: 'Months',
  },
  ...{
    free_days: 'Free days',
    working_hours: 'Working hours',
    email: 'E-mail',
    status_at: 'Status since',
    position_at: 'Time of the position',
  },
  ...{
    reverses_id: 'Reversed record',
    amount_base: 'Amount in base currency',
    branch_swift: 'SWIFT code of the branch',
    station_icao: 'ICAO code of the station',
  },
  ...{ manufacturer_partner_uid: 'Manufacturer (record number)' },
  ...{ source_doc_ref: 'Source document number', parent_ship: 'Parent shipment' },
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const spelled = (name: string) => name.split('_').map(w => WORDS[w] || w)

/** Points to a record of another table, so its value says nothing to a reader */
const isRecordNumber = (column: string) => /(^|_)(id|uid)$/.test(column) && !/(tax|national|cargox)_id$/.test(column)

/** purchase_order_id -> "Purchase order (record number)", name_ar -> "Name in Arabic", order_date -> "Order date" */
export function columnName(column: string): string {
  if (NAMES[column]) return NAMES[column]
  const [, text, lang] = /^(.*(?:name|label|description))_([a-z]{2})$/.exec(column) || []
  if (LANGUAGES[lang]) return `${columnName(text)} in ${LANGUAGES[lang]}`
  if (isRecordNumber(column)) return `${columnName(column.replace(/(_org)?_(id|uid)$/, ''))} (record number)`
  const [first, ...rest] = spelled(column.replace(/^is_/, '').replace(/_(at|on)$/, '_on'))
  return sentence([first, ...rest].join(' '))
}

/** Columns the builder offers for a field: all of them to save or filter by, and those a reader understands to show when picking */
export function columnChoices(cfg: LookupCfg, cols: { n: string }[]) {
  const names = cols.map(c => c.n)
  const app = isAppTable(cfg.table)
  // the app's own columns only come back where the field already uses one
  const used = [cfg.value, cfg.filter?.col, ...cfg.show, ...(cfg.fill || []).map(f => f.col)]
  const options = (app ? names.filter(c => !OWN.test(c) || used.includes(c)) : names).map(c => ({
    value: c,
    label: app ? columnName(c) : c,
  }))
  const shown = options.filter(
    o => o.value !== cfg.value && (!app || !isRecordNumber(o.value) || cfg.show.includes(o.value)),
  )
  return { options, shown }
}
