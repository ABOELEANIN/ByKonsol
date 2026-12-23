'use client'
// Excel, CSV and any-format upload of orders: reading files, the preview and saving it.
import { useRef, useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { errorText } from '@/shared/lib/format'
import { readWithAi } from '../data/aiImport'
import { convertOnServer } from '../data/convert'
import { saveOrders } from '../data/orders'
import {
  checkOrders,
  importPayload,
  importSummary,
  isReady,
  rowChunks,
  type ImportResult,
  type Lists,
  type OnExisting,
  type Preview,
} from '../lib/importRules'
import { isFormXlsx, sheetRows } from '../lib/importSheets'
import { fileToChunks, rowsToOrders, type Chunk } from '../lib/ordersBulk'
import { parseOrderWorkbook, type OrderKind, type ParsedOrder } from '../lib/ordersExcel'
import { parseCsv, type ApplyResult } from '../lib/ordersMapping'
import type { Flash } from './useOrderList'

type Scope = { supabase: Db; kind: OrderKind; company: string; flash: Flash }
type SetReading = (text: string) => void
type Show = (p: Partial<Preview> & Pick<Preview, 'orders' | 'file'>) => void

/** The checked orders of a file, before they are saved */
function usePreview(lists: Lists) {
  const [preview, setPreview] = useState<Preview | null>(null)
  const [onlyProblems, setOnlyProblems] = useState(false)
  const show: Show = p => {
    setOnlyProblems(false)
    setPreview({ problems: [], notes: [], ai: false, ...p, orders: checkOrders(p.orders, lists) })
  }
  const editPreview = (row: number, patch: Partial<ParsedOrder> | ((o: ParsedOrder) => Partial<ParsedOrder>)) => {
    const edited = (o: ParsedOrder) => ({ ...o, ...(typeof patch === 'function' ? patch(o) : patch) })
    setPreview(
      pv =>
        pv && {
          ...pv,
          orders: checkOrders(
            pv.orders.map(o => (o.row === row ? edited(o) : o)),
            lists,
          ),
        },
    )
  }
  return { preview, setPreview, onlyProblems, setOnlyProblems, show, editPreview }
}

/** Reads a file: the portal's own form at once, a table after its columns are matched, anything else with AI */
function useFileReader(scope: Scope, bulk: boolean, show: Show, setReading: SetReading) {
  const { supabase, kind, company, flash } = scope
  const fileRef = useRef<HTMLInputElement>(null)
  const [mapper, setMapper] = useState<{ rows: string[][]; fileName: string; note?: string } | null>(null)

  async function runAi(fileName: string, chunks: Chunk[]) {
    const answers = await readWithAi(chunks, { kind, company, fileName }, done =>
      setReading(`Organising the data with AI… ${done} of ${chunks.length}`),
    )
    const rows = answers.flatMap(a => a.rows)
    const errors = answers.flatMap(a => (a.error ? [a.error] : []))
    if (!rows.length) {
      flash(errors[0] || 'No order lines were found in that file', false)
      return
    }
    const notes = Array.from(new Set(answers.flatMap(a => a.notes))).slice(0, 20)
    show({ orders: rowsToOrders(rows), problems: Array.from(new Set(errors)), notes, file: fileName, ai: true })
  }

  async function tableRows(f: File, ext: string): Promise<{ rows: string[][]; note: string }> {
    if (ext === 'csv' || ext === 'tsv') return { rows: parseCsv(await f.text()), note: '' }
    if (ext !== 'xls' && f.size <= 4e6) return { rows: await sheetRows(f), note: '' }
    const r = await convertOnServer(f, ext, { supabase, company, say: setReading })
    const cut =
      'This file has 65,536 rows, the most an old .xls can hold, so the report was probably cut off. Export it again as .xlsx or CSV to get every row.'
    return { rows: r.rows, note: r.atLimit ? cut : '' }
  }

  async function read(f: File) {
    const ext = f.name.toLowerCase().split('.').pop() || ''
    // The portal's own form is read directly by everyone who can edit orders
    if ((ext === 'xlsx' || ext === 'xlsm') && (await isFormXlsx(f))) {
      const p = await parseOrderWorkbook(f, kind)
      show({ orders: p.orders, problems: p.problems, file: f.name })
      return
    }
    if (!bulk) {
      flash('Use the order form (Download form), or ask the Logistics Manager to upload other files', false)
      return
    }
    if (['xls', 'xlsx', 'xlsm', 'csv', 'tsv'].includes(ext)) {
      const { rows, note } = await tableRows(f, ext)
      if (rows.length) setMapper({ rows, fileName: f.name, note })
      else flash('The file looks empty', false)
      return
    }
    const { chunks } = await fileToChunks(f)
    if (chunks.length) await runAi(f.name, chunks)
    else flash('The file looks empty', false)
  }
  async function readFile(f: File) {
    try {
      setReading('Reading the file…')
      await read(f)
    } catch (e) {
      flash(`Could not read that file: ${errorText(e)}`, false)
    } finally {
      setReading('')
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  function mapperDone(r: ApplyResult) {
    const file = mapper?.fileName || ''
    setMapper(null)
    if (r.orders.length) show({ orders: r.orders, file, stats: r.stats })
    else flash('No order lines came out of that mapping. Check the order number column.', false)
  }
  async function mapperAi() {
    if (!mapper) return
    setMapper(null)
    await runAi(mapper.fileName, rowChunks(mapper.rows))
    setReading('')
  }
  return { fileRef, readFile, mapper, setMapper, mapperDone, mapperAi }
}

const BATCH = 100

/** Saves the orders in batches. One bad order stops its batch: that batch is saved one by one, keeping the reasons. */
async function saveAll(scope: Scope, orders: ParsedOrder[], on: OnExisting, setReading: SetReading) {
  const result: ImportResult = { saved: 0, skipped: 0, failures: [] }
  const save = async (part: ParsedOrder[]) => {
    const { data, error } = await saveOrders(scope.supabase, {
      p_kind: scope.kind,
      p_orders: part.map(o => importPayload(o, scope.kind, on)),
      p_company: scope.company,
    })
    if (error) return error.message
    result.saved += data?.saved?.length || 0
    result.skipped += data?.skipped?.length || 0
    return ''
  }
  for (let i = 0; i < orders.length; i += BATCH) {
    setReading(`Importing… ${i.toLocaleString()} of ${orders.length.toLocaleString()} orders`)
    const part = orders.slice(i, i + BATCH)
    if (!(await save(part))) continue
    for (const o of part) {
      const wrong = await save([o])
      if (wrong) result.failures.push(wrong)
    }
  }
  return result
}

export function useOrderImport({
  bulk,
  load,
  parties,
  incoterms,
  uoms,
  setBusy,
  ...scope
}: Scope & Lists & { bulk: boolean; load: () => Promise<void>; setBusy: (b: boolean) => void }) {
  const [reading, setReading] = useState('')
  const [onExisting, setOnExisting] = useState<OnExisting>('skip')
  const { show, ...view } = usePreview({ parties, incoterms, uoms })
  const reader = useFileReader(scope, bulk, show, setReading)

  async function importPreview() {
    const good = (view.preview?.orders || []).filter(isReady)
    if (!good.length) return
    setBusy(true)
    const result = await saveAll(scope, good, onExisting, setReading)
    setReading('')
    setBusy(false)
    const { failures } = result
    scope.flash(importSummary(result, good, onExisting), !failures.length)
    view.setPreview(pv =>
      pv && failures.length ? { ...pv, orders: pv.orders.filter(o => !isReady(o)), failures } : null,
    )
    load()
  }
  return { ...view, ...reader, reading, onExisting, setOnExisting, importPreview }
}
