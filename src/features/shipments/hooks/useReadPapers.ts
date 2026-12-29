import { useState } from 'react'
import { fileToChunks } from '@/features/orders/files'
import { createClient } from '@/infra/supabase/client'
import { needed, recordOf } from '@/shared/lib/answers'
import { errorText } from '@/shared/lib/format'
import { orderQueue } from '../data/goods'
import { readPaper, type Paper } from '../data/readPapers'
import { kindOf, lineName, type Picked, type Queue, type QueueLine } from '../lib/goods'
import type { OrderKind } from '../lib/shipmentOrders'
import { cargoToSave, invoiceRows, packingOf, type Cargo, type InvoiceRow, type Size } from '../lib/readPapers'

/** An invoice or packing list of about 600 rows */
const MOST_PARTS = 10
/** Free lines of a vendor or customer that an invoice is compared with: 5 pages of 100 */
const MOST_PAGES = 5

/** All free lines of the vendor or customer: an invoice can have goods that were not entered */
async function freeLines(kind: OrderKind, party: string): Promise<QueueLine[]> {
  const lines: QueueLine[] = []
  for (let page = 1; page <= MOST_PAGES; page++) {
    const asked = { kind, show: 'READY', party, page }
    const queue = recordOf<Queue>(needed(await orderQueue(createClient(), asked)))
    lines.push(...(queue?.lines ?? []))
    if (!queue?.lines.length || lines.length >= queue.total) break
  }
  return lines
}

type Read = {
  /** Purchase or sales, and the vendor or customer: whose papers these are */
  whose: string
  invoice: { file: string; rows: InvoiceRow[] } | null
  packing: { file: string; differs: Size[] } | null
  cargo: Cargo | null
}
type Request = { module: string; issued: boolean; party: string; goods: Picked[] }
const NOTHING = { invoice: null, packing: null, cargo: null }

/** The invoice and packing list of a new shipping request. They belong to one vendor or customer: with another one, nothing was read yet. */
export function useReadPapers({ module, issued, party, goods }: Request) {
  // Purchasing has the papers of the vendor and Sales those for the customer; who asks in its portal uploads none
  const open = !issued && !!party
  const kind = kindOf(module)
  const whose = `${kind} ${party}`
  const [read, setRead] = useState<Read>({ whose, ...NOTHING })
  const [busy, setBusy] = useState<Paper | null>(null)
  const [why, setWhy] = useState<{ whose: string; paper: Paper; text: string } | null>(null)
  const now = read.whose === whose ? read : { whose, ...NOTHING }
  // an answer that comes after another vendor or customer was chosen changes nothing of that one
  const put = (more: Partial<Read>) =>
    setRead(r => ({ ...(r.whose === whose ? r : { ...NOTHING }), ...more, whose }) as Read)

  async function chunksOf(file: File) {
    const { chunks } = await fileToChunks(file)
    if (!chunks.length) throw new Error('The file looks empty')
    if (chunks.length > MOST_PARTS)
      throw new Error('The file is too long to read completely. Split it into smaller files.')
    return chunks
  }
  async function invoice(file: File) {
    const chunks = await chunksOf(file)
    const chosen = goods.map(g => g.line)
    const had = new Set(chosen.map(l => l.id))
    const lines = [...chosen, ...(await freeLines(kind, party)).filter(l => !had.has(l.id))]
    const names = lines.map(l => `${lineName(l)} · ${l.uom}`)
    const rows = (await readPaper({ paper: 'INVOICE', kind, fileName: file.name, lines: names }, chunks)).flatMap(f =>
      invoiceRows(f, lines),
    )
    if (!rows.length) throw new Error('No goods of an invoice were found in this file.')
    put({ invoice: { file: file.name, rows } })
  }
  async function packing(file: File) {
    const found = packingOf(
      await readPaper({ paper: 'PACKING_LIST', kind, fileName: file.name, lines: [] }, await chunksOf(file)),
    )
    if (!found) throw new Error('No weight and no volume were found in this file.')
    put({ packing: { file: file.name, differs: found.differs }, cargo: found.cargo })
  }
  async function take(paper: Paper, file: File) {
    setBusy(paper)
    setWhy(null)
    try {
      await (paper === 'INVOICE' ? invoice(file) : packing(file))
    } catch (e) {
      setWhy({ whose, paper, text: errorText(e) })
    } finally {
      setBusy(null)
    }
  }
  return {
    ...now,
    /** Whether this kind of request asks for the papers */
    open,
    kind,
    toSave: open ? cargoToSave(now.cargo) : null,
    busy,
    why: why?.whose === whose ? why : null,
    take: (paper: Paper, file: File) => void take(paper, file),
    setSize: (size: Size, value: string) => now.cargo && put({ cargo: { ...now.cargo, [size]: value } }),
  }
}
export type ReadPapers = ReturnType<typeof useReadPapers>
