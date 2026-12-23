import { toolUseInput } from '@/shared/lib/claude'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/infra/supabase/server'
import { rateKey, rateOk } from '@/features/signup/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { id, numberIn, oneOf, rawText, readBody, text } from '@/infra/http/input'
import {
  canBulkOrders,
  flowAiKey,
  flowAiStatus,
  masterIncoterms,
  masterUoms,
  myPartnerCompaniesJ,
} from '@/features/orders/api'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * Turns any file the Logistics Manager uploads (a part of a spreadsheet, a CSV, a PDF, a photo, a Word text)
 * into order lines in the portal's shape. The browser sends big spreadsheets in parts and merges the answers.
 */
const ROW = {
  type: 'object',
  properties: {
    order_no: { type: 'string', description: 'Purchase/sales order number exactly as written. Empty if none.' },
    order_date: { type: 'string', description: 'YYYY-MM-DD. Empty if none.' },
    stakeholder_name: { type: 'string', description: 'Supplier (for a PO) or customer (for an SO) name' },
    stakeholder_tax_id: {
      type: 'string',
      description:
        'Their tax ID / tax registration number exactly as written. Empty if not in the data; never invent one.',
    },
    stakeholder_country: {
      type: 'string',
      description: 'ISO 2-letter country of the external organization if known, else empty',
    },
    incoterm: { type: 'string', description: 'One of the allowed Incoterm codes, or empty' },
    currency: { type: 'string', description: 'ISO currency code like USD, EUR, EGP, or empty' },
    line_no: {
      type: 'number',
      description: 'Line number within the order (1, 2, 3...). Use the source numbering if present.',
    },
    item_code: { type: 'string', description: 'Internal goods/service code (item code) / part number / SKU' },
    description_ar: { type: 'string', description: 'Arabic description if present' },
    description_en: { type: 'string', description: 'English description if present' },
    uom: {
      type: 'string',
      description: 'One of the allowed UOM codes (closest match, e.g. pcs/piece -> PC, kgs -> KG), or empty',
    },
    qty: { type: 'number' },
    hs_code: { type: 'string', description: 'HS / customs tariff code if present' },
    unit_price: {
      type: 'number',
      description: 'Price per unit. If only a line total is given, divide by the quantity.',
    },
  },
  required: ['order_no', 'stakeholder_name', 'item_code', 'qty', 'unit_price'],
}

const UPLOAD = {
  kind: oneOf('PO', 'SO'),
  company: id,
  text: rawText,
  file: rawText,
  mediaType: text,
  fileName: text,
  part: numberIn(1, 10_000),
  parts: numberIn(1, 10_000),
}

export async function POST(req: NextRequest) {
  const {
    kind,
    company,
    text: data,
    file,
    mediaType,
    fileName,
    part,
    parts,
  } = await readBody(req, UPLOAD, { large: true })
  if (!kind && !company) return NextResponse.json({ error: 'Nothing was sent' }, { status: 400 })
  if (!kind) return NextResponse.json({ error: 'Unknown order type' }, { status: 400 })

  const supabase = await createClient()
  const { data: allowed, error: permErr } = await canBulkOrders(supabase, { p_company: company })
  if (permErr || !allowed)
    return NextResponse.json(
      { error: 'Only the Logistics Manager can upload files in any format. Others can use the order form.' },
      { status: 403 },
    )

  const admin = createAdminClient()
  // one file is read in several parts, so the limit is per organization and generous
  if (!(await rateOk(admin, rateKey('ai-import', String(company)), 200, 60)))
    return NextResponse.json({ error: 'Too many tries. Please wait an hour and try again' }, { status: 429 })
  const [{ data: key }, { data: st }, inc, uom, parties] = await Promise.all([
    flowAiKey(admin),
    flowAiStatus(supabase),
    masterIncoterms(admin),
    masterUoms(admin),
    myPartnerCompaniesJ(supabase, { p_company: company, p_types: kind === 'PO' ? ['VND'] : ['CUS'] }),
  ])
  if (!key)
    return NextResponse.json(
      { error: 'No AI service key is saved yet. The Portal Super Admin can add it under AI SETTINGS.' },
      { status: 400 },
    )

  const incoterms = (inc.data || []).map(x => x.code)
  const uoms = (uom.data || [])
    .filter(x => (x.use || '').trim().toLowerCase() !== 'charge')
    .map(x => `${x.code} (${x.name})`)
  type Party = { name: string | null; tax_id: string | null; country: string | null; tax_id_verified: boolean | null }
  const known = ((parties.data || []) as Party[])
    .map(p => ({ name: p.name, tax_id: p.tax_id, country_code: p.country, tax_id_verified: p.tax_id_verified }))
    .filter(s => s.name)
    .map(
      s => `${s.name} | ${s.tax_id_verified === false ? '(temporary, no tax ID yet)' : s.tax_id} | ${s.country_code}`,
    )
    .slice(0, 400)

  const what =
    kind === 'PO'
      ? 'purchase orders (the external organization is the SUPPLIER)'
      : 'sales orders (the external organization is the CUSTOMER)'
  const system = `You turn messy business data into ${what} for a logistics portal. Return one row per order line through the "rows" tool.
Rules:
- Copy values exactly; do not invent order numbers, tax IDs, prices or quantities. Leave a field empty when it is not in the data.
- Header values (order number, date, external organization, Incoterm, currency) usually appear once per order; repeat them on every line of that order.
- If a known external organization below matches by name (spelling may differ a little), use its exact name and tax ID. Never take a tax ID from the list for a different organization.
- Incoterm must be one of: ${incoterms.join(', ')}. UOM must be one of: ${uoms.join(', ')}.
- Dates: write YYYY-MM-DD. Read day/month order from the data's context (Egypt and Europe write day first).
- Ignore totals, subtotals, VAT summary lines, signatures and page headers; they are not items.
- Put anything you assumed or could not read in "notes", in short plain sentences.
Known external organizations of this organization (name | tax ID | country):
${known.join('\n') || '(none yet)'}`

  const content: Record<string, unknown>[] = []
  if (file && mediaType === 'application/pdf')
    content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: file } })
  else if (file && /^image\/(png|jpeg|gif|webp)$/.test(mediaType))
    content.push({ type: 'image', source: { type: 'base64', media_type: mediaType, data: file } })
  content.push({
    type: 'text',
    text: `File: ${fileName || 'upload'}${parts && parts > 1 ? ` (part ${part} of ${parts}; the same orders may continue in other parts)` : ''}\n\n${data ? `Data:\n"""\n${data.slice(0, 120000)}\n"""` : 'The data is in the attached file.'}`,
  })

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key as string, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: st?.model || 'claude-sonnet-5-5',
      max_tokens: 16000,
      system,
      messages: [{ role: 'user', content }],
      tools: [
        {
          name: 'rows',
          description: 'The order lines found in the data',
          input_schema: {
            type: 'object',
            properties: { rows: { type: 'array', items: ROW }, notes: { type: 'array', items: { type: 'string' } } },
            required: ['rows'],
          },
        },
      ],
      tool_choice: { type: 'tool', name: 'rows' },
    }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok)
    return NextResponse.json({ error: j?.error?.message || `The AI service answered ${r.status}` }, { status: 502 })
  const out = toolUseInput<{ rows?: unknown[]; notes?: string[] }>(j) || {}
  const cut = j.stop_reason === 'max_tokens'
  return NextResponse.json({
    rows: Array.isArray(out.rows) ? out.rows : [],
    notes: [
      ...(out.notes || []),
      ...(cut ? ['This part was too long to read completely; split the file into smaller files.'] : []),
    ],
  })
}
