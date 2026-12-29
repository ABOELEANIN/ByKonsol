// Has a paper read by the AI, one part at a time. The file goes to the server and the AI only; nothing keeps it.
import type { Chunk } from '@/features/orders/files'

export type Paper = 'INVOICE' | 'PACKING_LIST'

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
export function readPaper(paper: Paper, fileName: string, chunks: Chunk[], lines: string[]): Promise<unknown[]> {
  const about = { paper, fileName, lines, parts: chunks.length }
  return Promise.all(chunks.map((c, i) => readPart(c, { ...about, part: i + 1 })))
}
