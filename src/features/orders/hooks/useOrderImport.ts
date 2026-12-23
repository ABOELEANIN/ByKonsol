'use client'
import { errorText } from '@/shared/lib/format'
import { useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import {
  KIND_LABEL,
  buildOrderWorkbook,
  parseOrderWorkbook,
  saveBlob,
  type OrderKind,
  type ParsedOrder,
} from '../lib/ordersExcel'
import { fileToChunks, ordersToCsv, rowsToOrders, type AiRow, type Chunk } from '../lib/ordersBulk'
import { parseCsv, type ApplyResult } from '../lib/ordersMapping'
import { Opt, Party, Order, today } from '../lib/ordersShared'
import { saveOrders } from '../data/orders'
import { downloadImportFile, removeImportFiles, uploadImportFile } from '../data/imports'
import { loadExcel, richText } from '@/shared/lib/excel'

// Excel, CSV and any-format upload of orders: reading files, the preview and saving it.
export function useOrderImport({
  kind,
  L,
  bulk,
  company,
  companyLabel,
  flash,
  load,
  parties,
  incoterms,
  uoms,
  setBusy,
  shown,
  supabase,
}: {
  kind: OrderKind
  L: (typeof KIND_LABEL)[OrderKind]
  bulk: boolean
  company: string
  companyLabel: (id: string) => string
  flash: (msg: string, ok?: boolean) => void
  load: () => Promise<void>
  parties: Party[]
  incoterms: Opt[]
  uoms: Opt[]
  setBusy: (b: boolean) => void
  shown: Order[]
  supabase: ReturnType<typeof createClient>
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  type Stats = ApplyResult['stats']
  const [preview, setPreview] = useState<{
    orders: ParsedOrder[]
    problems: string[]
    notes: string[]
    file: string
    ai: boolean
    stats?: Stats
    failures?: string[]
  } | null>(null)
  const [onExisting, setOnExisting] = useState<'skip' | 'update'>('skip')
  const [onlyProblems, setOnlyProblems] = useState(false)
  const [mapper, setMapper] = useState<{ rows: string[][]; fileName: string; note?: string } | null>(null)
  const [reading, setReading] = useState<string>('')
  const normTax = (t: string) => t.replace(/[^0-9a-z]/gi, '').toUpperCase()

  async function downloadForm() {
    try {
      saveBlob(
        await buildOrderWorkbook(
          kind,
          incoterms.map(i => i.code),
          uoms.map(u => u.code),
        ),
        `${L.file}_Form.xlsx`,
      )
    } catch (e) {
      flash(`Could not build the form: ${errorText(e)}`, false)
    }
  }
  const exportRows = () =>
    shown.map(o => ({
      ...o,
      notes: o.notes || '',
      incoterm: o.incoterm || '',
      currency: o.currency || '',
      stakeholder_tax: o.stakeholders?.tax_id || '',
      stakeholder_name: o.stakeholders?.name || '',
      stakeholder_country: o.stakeholders?.country_code || '',
      lines: o.lines.map(l => ({
        ...l,
        description_ar: l.description_ar || '',
        description_en: l.description_en || '',
        hs_code: l.hs_code || '',
      })),
    }))
  async function exportShown(format: 'xlsx' | 'csv') {
    try {
      const name = `${L.file}${company ? `_${companyLabel(company).replace(/\W+/g, '_')}` : ''}_${today()}`
      if (format === 'csv') saveBlob(ordersToCsv(kind, exportRows()), `${name}.csv`)
      else
        saveBlob(
          await buildOrderWorkbook(
            kind,
            incoterms.map(i => i.code),
            uoms.map(u => u.code),
            exportRows(),
          ),
          `${name}.xlsx`,
        )
    } catch (e) {
      flash(`Could not export: ${errorText(e)}`, false)
    }
  }

  /** Checks every order and matches external organizations the company already has. */
  function validate(list: ParsedOrder[]): ParsedOrder[] {
    // Match against every Master Data partner; active partners and linked external organizations win ties
    const ranked = [...parties].sort((a, b) => Number(b.active) - Number(a.active) || Number(!!b.id) - Number(!!a.id))
    const byTax = new Map<string, Party>(),
      byName = new Map<string, Party>()
    for (const p of ranked) {
      const t = normTax(p.tax_id),
        n = p.name.trim().toLowerCase().replace(/\s+/g, ' ')
      if (t && !byTax.has(t)) byTax.set(t, p)
      if (n && !byName.has(n)) byName.set(n, p)
    }
    const seen = new Set<string>()
    return list.map(o0 => {
      const o: ParsedOrder = { ...o0, problems: [], stakeholder_id: undefined, partner_key: undefined }
      const tax = normTax(o.stakeholder?.tax_id || '')
      const p =
        (tax && byTax.get(tax)) ||
        (o.stakeholder?.name ? byName.get(o.stakeholder.name.trim().toLowerCase().replace(/\s+/g, ' ')) : undefined)
      if (p) {
        o.stakeholder_id = p.id || undefined
        o.partner_key = p.key
        if (p.approval === 'rejected') o.problems.push(`${p.name} was rejected as an external organization`)
      } else if (!o.stakeholder?.name && !tax) o.problems.push('No external organization name or tax ID')
      else if (tax && !o.stakeholder?.name) o.problems.push('New external organization: add the name')
      if (!o.order_no) o.problems.push('Order number is missing')
      if (!/^\d{4}-\d{2}-\d{2}$/.test(o.order_date || '')) o.problems.push('Order date is missing or not a date')
      if (o.incoterm && !incoterms.some(i => i.code === o.incoterm)) o.problems.push(`Unknown Incoterm "${o.incoterm}"`)
      if (!o.lines.length) o.problems.push('No goods & services')
      const nums = new Set<number>()
      o.lines.forEach(l => {
        const bad: string[] = []
        if (!Number.isInteger(l.line_no) || l.line_no < 1) bad.push('line number')
        if (nums.has(l.line_no)) bad.push('repeated line number')
        nums.add(l.line_no)
        if (!l.item_code) bad.push('goods/service code')
        if (!l.description_ar && !l.description_en) bad.push('description')
        if (!l.uom) bad.push('UOM')
        else if (!uoms.some(u => u.code === l.uom)) bad.push(`UOM "${l.uom}"`)
        if (!(l.qty > 0)) bad.push('QTY')
        if (!(l.unit_price >= 0)) bad.push('unit price')
        if (bad.length) o.problems.push(`Line ${l.line_no || '?'}: check ${bad.join(', ')}`)
      })
      const key = `${(o.partner_key || o.stakeholder_id || tax || o.stakeholder?.name || '').toUpperCase()}|${o.order_no.toUpperCase()}`
      if (seen.has(key)) o.problems.push('This order appears twice in the file')
      seen.add(key)
      return o
    })
  }
  const editPreview = (row: number, patch: Partial<ParsedOrder> | ((o: ParsedOrder) => Partial<ParsedOrder>)) =>
    setPreview(
      pv =>
        pv && {
          ...pv,
          orders: validate(
            pv.orders.map(o => (o.row === row ? { ...o, ...(typeof patch === 'function' ? patch(o) : patch) } : o)),
          ),
        },
    )

  /** Sends a big or old spreadsheet to the server converter and gets its rows back. */
  async function convertOnServer(f: File, ext: string): Promise<{ rows: string[][]; atLimit: boolean }> {
    if (typeof CompressionStream === 'undefined')
      throw new Error('This browser is too old to convert the file; save it as CSV instead')
    setReading(`Uploading ${(f.size / 1e6).toFixed(1)} MB…`)
    const gz = await new Response(f.stream().pipeThrough(new CompressionStream('gzip'))).blob()
    const path = `${company}/${crypto.randomUUID().replace(/-/g, '')}.${ext}.gz`
    const up = await uploadImportFile(supabase, path, gz)
    if (up.error) throw new Error(`Upload failed: ${up.error.message}`)
    setReading('Converting the spreadsheet on the server…')
    const { data: sess } = await supabase.auth.getSession()
    const res = await fetch('/api/xls2csv', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sess.session?.access_token || ''}` },
      body: JSON.stringify({ path }),
    })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) {
      await removeImportFiles(supabase, [path])
      throw new Error(j.error || `The converter answered ${res.status}`)
    }
    setReading(`Reading ${Number(j.rows || 0).toLocaleString()} rows…`)
    const dl = await downloadImportFile(supabase, j.csv_path)
    await removeImportFiles(supabase, [j.csv_path])
    if (dl.error || !dl.data) throw new Error('The converted file could not be downloaded')
    const text = await new Response(dl.data.stream().pipeThrough(new DecompressionStream('gzip'))).text()
    return { rows: parseCsv(text), atLimit: !!j.at_row_limit }
  }
  /** Is this .xlsx the portal's own form (Header and Detail tabs)? Reads only the sheet list. */
  async function isFormXlsx(f: File) {
    const JSZip = (await import('jszip')).default
    const zip = await JSZip.loadAsync(await f.arrayBuffer())
    const xml = (await zip.file('xl/workbook.xml')?.async('string')) || ''
    const names = Array.from(xml.matchAll(/<sheet [^>]*name="([^"]+)"/g)).map(m => m[1].trim().toLowerCase())
    return names.includes('header') && names.includes('detail')
  }
  async function smallXlsxRows(f: File): Promise<string[][]> {
    const ExcelJS = await loadExcel()
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await f.arrayBuffer())
    const ws = wb.worksheets.reduce((a, b) => (b.rowCount * b.columnCount > a.rowCount * a.columnCount ? b : a))
    const rows: string[][] = []
    ws.eachRow({ includeEmpty: false }, row => {
      const out: string[] = []
      row.eachCell({ includeEmpty: true }, (c, i) => {
        const v = c.value as unknown
        out[i - 1] =
          v == null
            ? ''
            : v instanceof Date
              ? v.toISOString().slice(0, 10)
              : typeof v === 'object'
                ? ((o: { result?: unknown; text?: unknown; richText?: unknown }) =>
                    String(o.result ?? o.text ?? richText(o.richText)))(v)
                : String(v)
      })
      rows.push(Array.from(out, x => (x ?? '').trim()))
    })
    return rows
  }

  async function runAi(fileName: string, chunks: Chunk[]) {
    const rows: AiRow[] = [],
      notes: string[] = [],
      errors: string[] = []
    let done = 0
    setReading(`Organising the data with AI… 0 of ${chunks.length}`)
    const run = async (c: Chunk, i: number) => {
      const res = await fetch('/api/orders/ai-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, company, fileName, part: i + 1, parts: chunks.length, ...c }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) errors.push(j.error || `Part ${i + 1} could not be read`)
      else {
        rows.push(...(j.rows || []))
        notes.push(...(j.notes || []))
      }
      done++
      setReading(`Organising the data with AI… ${done} of ${chunks.length}`)
    }
    for (let i = 0; i < chunks.length; i += 3) await Promise.all(chunks.slice(i, i + 3).map((c, k) => run(c, i + k)))
    if (!rows.length) {
      flash(errors[0] || 'No order lines were found in that file', false)
      return
    }
    setOnlyProblems(false)
    setPreview({
      orders: validate(rowsToOrders(rows)),
      problems: Array.from(new Set(errors)),
      notes: Array.from(new Set(notes)).slice(0, 20),
      file: fileName,
      ai: true,
    })
  }

  async function readFile(f: File) {
    const ext = f.name.toLowerCase().split('.').pop() || ''
    try {
      setReading('Reading the file…')
      const tabular = ['xls', 'xlsx', 'xlsm', 'csv', 'tsv'].includes(ext)
      // The portal's own form is read directly by everyone who can edit orders
      if ((ext === 'xlsx' || ext === 'xlsm') && (await isFormXlsx(f))) {
        const p = await parseOrderWorkbook(f, kind)
        setOnlyProblems(false)
        setPreview({ orders: validate(p.orders), problems: p.problems, notes: [], file: f.name, ai: false })
        return
      }
      if (!bulk) {
        flash('Use the order form (Download form), or ask the Logistics Manager to upload other files', false)
        return
      }
      if (tabular) {
        let rows: string[][] = [],
          note = ''
        if (ext === 'csv' || ext === 'tsv') rows = parseCsv(await f.text())
        else if (ext === 'xls' || f.size > 4e6) {
          const r = await convertOnServer(f, ext)
          rows = r.rows
          if (r.atLimit)
            note =
              'This file has 65,536 rows, the most an old .xls can hold, so the report was probably cut off. Export it again as .xlsx or CSV to get every row.'
        } else rows = await smallXlsxRows(f)
        if (!rows.length) {
          flash('The file looks empty', false)
          return
        }
        setMapper({ rows, fileName: f.name, note })
        return
      }
      const r = await fileToChunks(f)
      if (!r.chunks.length) {
        flash('The file looks empty', false)
        return
      }
      await runAi(f.name, r.chunks)
    } catch (e) {
      flash(`Could not read that file: ${errorText(e)}`, false)
    } finally {
      setReading('')
      if (fileRef.current) fileRef.current.value = ''
    }
  }
  function mapperDone(r: ApplyResult) {
    const name = mapper?.fileName || ''
    setMapper(null)
    if (!r.orders.length) {
      flash('No order lines came out of that mapping. Check the order number column.', false)
      return
    }
    setOnlyProblems(false)
    setPreview({ orders: validate(r.orders), problems: [], notes: [], file: name, ai: false, stats: r.stats })
  }
  async function mapperAi() {
    if (!mapper) return
    const { rows, fileName } = mapper
    setMapper(null)
    const lines = rows.map(r => r.join('\t'))
    const chunks: Chunk[] = []
    for (let i = 0; i < lines.length; i += 60)
      chunks.push({ text: [...(i ? lines.slice(0, 1) : []), ...lines.slice(i, i + 60)].join('\n') })
    try {
      await runAi(fileName, chunks)
    } finally {
      setReading('')
    }
  }
  async function importPreview() {
    if (!preview) return
    const good = preview.orders.filter(o => !o.problems.length)
    if (!good.length) return
    setBusy(true)
    const toPayload = (o: ParsedOrder) => ({
      stakeholder_id: o.stakeholder_id,
      partner_key: o.stakeholder_id ? undefined : o.partner_key,
      stakeholder:
        o.stakeholder_id || o.partner_key
          ? undefined
          : { ...o.stakeholder, category: kind === 'PO' ? 'VENDOR' : 'CLIENT' },
      order_no: o.order_no,
      order_date: o.order_date,
      incoterm: o.incoterm,
      currency: o.currency,
      lines: o.lines,
      on_existing: onExisting,
    })
    let saved = 0,
      skipped = 0
    const failures: string[] = []
    const BATCH = 100
    for (let i = 0; i < good.length; i += BATCH) {
      setReading(`Importing… ${Math.min(i, good.length).toLocaleString()} of ${good.length.toLocaleString()} orders`)
      const part = good.slice(i, i + BATCH)
      const { data, error } = await saveOrders(supabase, {
        p_kind: kind,
        p_orders: part.map(toPayload),
        p_company: company,
      })
      if (!error) {
        saved += data?.saved?.length || 0
        skipped += data?.skipped?.length || 0
        continue
      }
      // One bad order stops its whole batch: save the rest one by one and keep the reasons
      for (const o of part) {
        const r = await saveOrders(supabase, { p_kind: kind, p_orders: [toPayload(o)], p_company: company })
        if (r.error) failures.push(r.error.message)
        else {
          saved += r.data?.saved?.length || 0
          skipped += r.data?.skipped?.length || 0
        }
      }
    }
    setReading('')
    setBusy(false)
    const temp = good.some(o => !o.stakeholder_id && !o.partner_key && !o.stakeholder?.tax_id)
    flash(
      `${saved.toLocaleString()} ${saved === 1 ? 'order' : 'orders'} ${onExisting === 'update' ? 'imported or updated' : 'imported'}${skipped ? `, ${skipped.toLocaleString()} already in the portal skipped` : ''}${failures.length ? `, ${failures.length} failed` : ''}${temp ? '. External organizations without a tax ID got a temporary ID; verify them at the top of the page' : ''}`,
      !failures.length,
    )
    if (failures.length) setPreview(pv => pv && { ...pv, orders: pv.orders.filter(o => o.problems.length), failures })
    else setPreview(null)
    load()
  }
  return {
    downloadForm,
    editPreview,
    exportShown,
    fileRef,
    importPreview,
    mapper,
    mapperAi,
    mapperDone,
    onExisting,
    onlyProblems,
    preview,
    readFile,
    reading,
    setMapper,
    setOnExisting,
    setOnlyProblems,
    setPreview,
  }
}
