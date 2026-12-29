// Has a paper read by the AI, one part at a time. The file goes to the server and the AI only; nothing keeps it.
import type { Chunk } from '@/features/orders/files'
import type { OrderKind } from '../lib/shipmentOrders'

export type Paper = 'INVOICE' | 'PACKING_LIST'

/** `kind`: goods of purchase or of sales orders; `lines`: the names of the order lines an invoice is matched with */
type About = { paper: Paper; kind: OrderKind; fileName: string; lines: string[] }

async function readPart(part: Chunk, about: object): Promise<unknown> {
  const res = await fetch('/api/shipments/read-paper', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...about, ...part }),
  })
  const answer = await res.json().catch(() => null)
  if (!res.ok || !answer?.found) throw new Error(answer?.error || 'The file could not be read. Please try again.')
  return answer.found
}

/** What the paper says, part by part. When one part cannot be read, all of it counts as not read. */
export function readPaper(about: About, chunks: Chunk[]): Promise<unknown[]> {
  return Promise.all(chunks.map((c, i) => readPart(c, { ...about, parts: chunks.length, part: i + 1 })))
}
