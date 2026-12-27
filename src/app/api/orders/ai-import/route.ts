import { toolUseInput } from '@/shared/lib/claude'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/infra/supabase/server'
import { askClaude, type ClaudeAnswer } from '@/infra/http/aiService'
import { errorText } from '@/shared/lib/format'
import { refuse } from '@/infra/http/refuse'
import { rateKey, rateOk } from '@/features/signup/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { id, numberIn, oneOf, rawText, readBody, text } from '@/infra/http/input'
import { aiMeter } from '@/features/platform/api'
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

type Upload = Awaited<ReturnType<typeof readBody<typeof UPLOAD>>>
type Party = { name: string | null; tax_id: string | null; country: string | null; tax_id_verified: boolean | null }
const partyLine = (p: Party) =>
  `${p.name} | ${p.tax_id_verified === false ? '(temporary, no tax ID yet)' : p.tax_id} | ${p.country}`

const WHAT: Record<'PO' | 'SO', string> = {
  PO: 'purchase orders (the external organization is the SUPPLIER)',
  SO: 'sales orders (the external organization is the CUSTOMER)',
}
/** The rules for reading an order, with the codes and external organizations it may name. */
async function rulesFor(
  admin: ReturnType<typeof createAdminClient>,
  supabase: Awaited<ReturnType<typeof createClient>>,
  kind: 'PO' | 'SO',
  company: string,
) {
  const [inc, uom, parties] = await Promise.all([
    masterIncoterms(admin),
    masterUoms(admin),
    myPartnerCompaniesJ(supabase, { p_company: company, p_types: kind === 'PO' ? ['VND'] : ['CUS'] }),
  ])
  const incoterms = (inc.data || []).map(x => x.code)
  const uoms = (uom.data || [])
    .filter(x => (x.use || '').trim().toLowerCase() !== 'charge')
    .map(x => `${x.code} (${x.name})`)
  const known = ((parties.data || []) as Party[])
    .filter(p => p.name)
    .map(partyLine)
    .slice(0, 400)
  return `You turn messy business data into ${WHAT[kind]} for a logistics portal. Return one row per order line through the "rows" tool.
Rules:
- Copy values exactly; do not invent order numbers, tax IDs, prices or quantities. Leave a field empty when it is not in the data.
- Header values (order number, date, external organization, Incoterm, currency) usually appear once per order; repeat them on every line of that order.
- If a known external organization below matches by name (spelling may differ a little), use its exact name and tax ID. Never take a tax ID from the list for a different organization.
- Incoterm must be one of: ${incoterms.join(', ')}. UOM must be one of: ${uoms.join(', ')}. FCA is written as FCS when the goods are handed over at the premises of the seller or shipper, as FCC when at the premises or terminal of the carrier, and as FCA when the document does not say where.
- Dates: write YYYY-MM-DD. Read day/month order from the data's context (Egypt and Europe write day first).
- Ignore totals, subtotals, VAT summary lines, signatures and page headers; they are not items.
- Put anything you assumed or could not read in "notes", in short plain sentences.
Known external organizations of this organization (name | tax ID | country):
${known.join('\n') || '(none yet)'}`
}

/** The file itself where the AI can look at it, and what is known about it in words. */
function contentOf({ file, mediaType, fileName, part, parts, text: data }: Upload) {
  const source = { type: 'base64', media_type: mediaType, data: file }
  const looked: Record<string, unknown>[] = []
  if (file && mediaType === 'application/pdf') looked.push({ type: 'document', source })
  else if (file && /^image\/(png|jpeg|gif|webp)$/.test(mediaType)) looked.push({ type: 'image', source })
  const which = parts && parts > 1 ? ` (part ${part} of ${parts}; the same orders may continue in other parts)` : ''
  const words = data ? `Data:\n"""\n${data.slice(0, 120000)}\n"""` : 'The data is in the attached file.'
  return [...looked, { type: 'text', text: `File: ${fileName || 'upload'}${which}\n\n${words}` }]
}

const ROWS_TOOL = {
  name: 'rows',
  description: 'The order lines found in the data',
  input_schema: {
    type: 'object',
    properties: { rows: { type: 'array', items: ROW }, notes: { type: 'array', items: { type: 'string' } } },
    required: ['rows'],
  },
}
/** The rows the AI found, with its remarks. */
function found(j: ClaudeAnswer) {
  const out = toolUseInput<{ rows?: unknown[]; notes?: string[] }>(j) || {}
  const cut = j.stop_reason === 'max_tokens'
  return {
    rows: Array.isArray(out.rows) ? out.rows : [],
    notes: [
      ...(out.notes || []),
      ...(cut ? ['This part was too long to read completely; split the file into smaller files.'] : []),
    ],
  }
}

export async function POST(req: NextRequest) {
  const upload = await readBody(req, UPLOAD, { large: true })
  const { kind, company } = upload
  if (!kind) return refuse(company ? 'Unknown order type' : 'Nothing was sent', 400)

  const supabase = await createClient()
  const { data: allowed, error: permErr } = await canBulkOrders(supabase, { p_company: company })
  if (permErr || !allowed)
    return refuse('Only the Logistics Manager can upload files in any format. Others can use the order form.', 403)

  const admin = createAdminClient()
  // one file is read in several parts, so the limit is per organization and generous
  if (!(await rateOk(admin, rateKey('ai-import', String(company)), 200, 60)))
    return refuse('Too many tries. Please wait an hour and try again', 429)
  const [{ data: key }, { data: st }, system] = await Promise.all([
    flowAiKey(admin),
    flowAiStatus(supabase),
    rulesFor(admin, supabase, kind, company),
  ])
  if (!key) return refuse('No AI service key is saved yet. The Portal Super Admin can add it under AI SETTINGS.', 400)

  const question = {
    model: st?.model || 'claude-sonnet-5-5',
    max_tokens: 16000,
    system,
    messages: [{ role: 'user', content: contentOf(upload) }],
    tools: [ROWS_TOOL],
    tool_choice: { type: 'tool', name: 'rows' },
  }
  try {
    return NextResponse.json(
      found(await askClaude(String(key), question, 52_000, aiMeter(admin, company, 'order-import'))),
    )
  } catch (e) {
    return refuse(errorText(e), 502)
  }
}
