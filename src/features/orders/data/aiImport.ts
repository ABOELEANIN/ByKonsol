// The AI that turns any file into order rows, one part at a time.
import type { AiRow, Chunk } from '../lib/ordersBulk'

export interface AiAnswer {
  rows: AiRow[]
  notes: string[]
  error?: string
}
interface Scope {
  kind: string
  company: string
  fileName: string
}

async function readPart(c: Chunk, i: number, parts: number, scope: Scope): Promise<AiAnswer> {
  const failed = `Part ${i + 1} could not be read`
  try {
    const res = await fetch('/api/orders/ai-import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...scope, part: i + 1, parts, ...c }),
    })
    const j = await res.json().catch(() => ({}))
    return res.ok ? { rows: j.rows || [], notes: j.notes || [] } : { rows: [], notes: [], error: j.error || failed }
  } catch {
    return { rows: [], notes: [], error: failed } // no connection: the other parts still count
  }
}

/** Reads the parts, three at a time. The answers come back in the order of the file, whichever is ready first. */
export async function readWithAi(chunks: Chunk[], scope: Scope, onPart: (done: number) => void): Promise<AiAnswer[]> {
  const answers: AiAnswer[] = []
  let done = 0
  onPart(0)
  for (let i = 0; i < chunks.length; i += 3) {
    const group = chunks.slice(i, i + 3).map(async (c, k) => {
      const answer = await readPart(c, i + k, chunks.length, scope)
      onPart(++done)
      return answer
    })
    answers.push(...(await Promise.all(group)))
  }
  return answers
}
